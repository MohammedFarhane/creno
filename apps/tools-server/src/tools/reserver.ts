/**
 * Outil `reserver` : réserver une séance pour la personne du jeton. Profils : membre ; responsable, pour lui-même.
 * Origine `confirmation` (bouton « Confirmer ») : revérifie tout, écrit, puis envoie l'e-mail de confirmation.
 * Toute autre origine : vérification à blanc, rien n'est écrit (SPEC.md, « Architecture », point 7, et « Validation humaine »).
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { maintenant, type Identite } from '@creno/server-kit';
import {
  OUTIL_RESERVER,
  reserverParametresSchema,
  reserverResultatSchema,
  type ReserverParametres,
  type ReserverResultat,
} from '@creno/shared';
import { dansUneTransaction } from '../db/pool.js';
import * as requetes from '../db/requetes.js';
import type { MembreLu } from '../db/requetes.js';
import { repondreApresEcriture, TEXTES_ECHEC_EMAIL, type Avis } from '../mail/envoyer.js';
import { modeleReservation } from '../mail/modeles.js';
import { CRENEAU_INTROUVABLE, deciderReservation, type RefusReservation } from '../rules/reservation.js';
import {
  avertissementsReservation,
  decrireSeance,
  meteoDeLaSeance,
  proteger,
  refuserMembreInconnu,
  resultat,
  verifierProfil,
  type Dependances,
} from './commun.js';

export const NOM_OUTIL = OUTIL_RESERVER.nom;

/** Description lue par le modèle, partagée avec le back (@creno/shared). */
const DESCRIPTION = OUTIL_RESERVER.description;

/** Refus d'une règle métier : rien n'est écrit, l'explication vient de la règle. */
function donneesRefus(creneauId: number, refusRegle: RefusReservation): ReserverResultat {
  return {
    statut: 'refusee',
    creneauId,
    resume: refusRegle.explication,
    avertissements: [],
    raisonRefus: refusRegle.raison,
    reservationId: null,
  };
}

/** Le même refus, comme réponse d'outil. */
function refusee(creneauId: number, refusRegle: RefusReservation): CallToolResult {
  return resultat(donneesRefus(creneauId, refusRegle));
}

/**
 * Réserve, ou vérifie à blanc, un créneau pour la personne du jeton.
 *
 * Qui peut l'appeler : un membre, ou le responsable pour lui-même, sans contrôle de niveau (décision du 10 décembre 2026).
 * Ce qu'il refuse : créneau introuvable ou annulé, séance commencée, niveau insuffisant (membre), déjà réservé,
 * séance complète, chevauchement. L'identité vient du jeton : le modèle ne peut pas désigner une autre personne.
 */
export async function reserver(
  parametres: ReserverParametres,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const interdit = await verifierProfil(NOM_OUTIL, identite, ['membre', 'responsable'], dependances);
  if (interdit !== null) {
    return interdit;
  }
  const membre = await requetes.lireMembre(dependances.db, identite.membreId);
  // Le profil lu en base doit être celui du jeton : un jeton ancien ne donne pas un profil qui a changé.
  if (membre === undefined || membre.profil !== identite.profil) {
    return refuserMembreInconnu(NOM_OUTIL, identite, membre !== undefined, dependances);
  }
  return identite.origine === 'confirmation'
    ? reserverPourDeBon(parametres.creneauId, membre, identite, dependances)
    : verifierABlanc(parametres.creneauId, membre, identite, dependances);
}

/** Vérification à blanc : les règles et les avertissements, sans aucune écriture. */
async function verifierABlanc(
  creneauId: number,
  membre: MembreLu,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const instant = maintenant();
  const creneau = await requetes.lireCreneau(dependances.db, creneauId);
  if (creneau === undefined) {
    return refusee(creneauId, CRENEAU_INTROUVABLE);
  }
  const reservees = await requetes.seancesReservees(dependances.db, membre.id);
  const refusRegle = deciderReservation(creneau, membre, reservees, instant);
  if (refusRegle !== null) {
    return refusee(creneauId, refusRegle);
  }

  const meteo = await meteoDeLaSeance(creneau, instant, identite, dependances);
  const donnees: ReserverResultat = {
    statut: 'a_confirmer',
    creneauId,
    resume: `Réserver ${decrireSeance(creneau)}.`,
    avertissements: avertissementsReservation(creneau, instant, meteo, membre.profil === 'responsable'),
    raisonRefus: null,
    reservationId: null,
  };
  return resultat(donnees);
}

/**
 * Écriture après le clic : dans une transaction, avec le membre puis le créneau verrouillés,
 * toutes les règles sont revérifiées avant l'ajout. La place a pu être prise entre-temps.
 * Open-Meteo n'est pas appelé ici : on ne fait pas attendre une transaction qui tient des verrous.
 * L'e-mail part une fois la transaction validée, jamais avant : il ne peut pas annoncer une réservation défaite.
 */
async function reserverPourDeBon(
  creneauId: number,
  membre: MembreLu,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const ecriture = await dansUneTransaction(dependances.db, async (client): Promise<{ donnees: ReserverResultat; avis: Avis | null }> => {
    await requetes.verrouillerMembre(client, membre.id);
    await requetes.verrouillerCreneau(client, creneauId);
    const instant = maintenant();
    const creneau = await requetes.lireCreneau(client, creneauId);
    if (creneau === undefined) {
      return { donnees: donneesRefus(creneauId, CRENEAU_INTROUVABLE), avis: null };
    }
    const reservees = await requetes.seancesReservees(client, membre.id);
    const refusRegle = deciderReservation(creneau, membre, reservees, instant);
    if (refusRegle !== null) {
      return { donnees: donneesRefus(creneauId, refusRegle), avis: null };
    }

    const reservationId = await requetes.ajouterReservation(client, {
      membreId: membre.id,
      creneauId,
      origine: 'membre',
      reserveeA: instant,
    });
    const donnees: ReserverResultat = {
      statut: 'reservee',
      creneauId,
      resume: `Réservé : ${decrireSeance(creneau)}.`,
      avertissements: avertissementsReservation(creneau, instant, null, membre.profil === 'responsable'),
      raisonRefus: null,
      reservationId,
    };
    const avis: Avis = {
      membreId: membre.id,
      sorte: 'reservation',
      modele: modeleReservation(membre.nom, creneau),
      siEchec: TEXTES_ECHEC_EMAIL.reservation,
    };
    return { donnees, avis };
  });
  return repondreApresEcriture(ecriture, identite, dependances);
}

/** Inscrit l'outil sur le serveur MCP de la requête, pour la personne du jeton. */
export function enregistrerReserver(serveur: McpServer, identite: Identite, dependances: Dependances): void {
  serveur.registerTool(
    NOM_OUTIL,
    {
      title: 'Réserver un créneau',
      description: DESCRIPTION,
      inputSchema: reserverParametresSchema,
      outputSchema: reserverResultatSchema,
    },
    (parametres) => proteger(NOM_OUTIL, identite, dependances, () => reserver(parametres, identite, dependances)),
  );
}
