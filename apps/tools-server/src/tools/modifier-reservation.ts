/**
 * Outil `modifier_reservation` : remplacer une réservation à venir de la personne du jeton par une autre séance.
 * Profils : membre ; responsable, pour lui-même. Après le clic, la nouvelle réservation et l'annulation de l'ancienne
 * sont écrites ensemble, puis l'e-mail de confirmation part. SPEC.md, « Annuler et modifier » (décision du
 * 14 décembre 2026 pour le responsable).
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { maintenant, type Identite } from '@creno/server-kit';
import {
  modifierReservationParametresSchema,
  modifierReservationResultatSchema,
  OUTIL_MODIFIER_RESERVATION,
  type ModifierReservationParametres,
  type ModifierReservationResultat,
  type RaisonRefusModification,
} from '@creno/shared';
import { DELAI_ANNULATION_HEURES } from '../config/settings.js';
import { dansUneTransaction, type Executeur } from '../db/pool.js';
import * as requetes from '../db/requetes.js';
import type { CreneauLu, MembreLu, ReservationLue, SeanceReservee } from '../db/requetes.js';
import { repondreApresEcriture, TEXTES_ECHEC_EMAIL, type Avis } from '../mail/envoyer.js';
import { modeleModification } from '../mail/modeles.js';
import { raisonNonAnnulable, type RaisonNonAnnulable } from '../rules/annulation.js';
import { CRENEAU_INTROUVABLE, deciderReservation } from '../rules/reservation.js';
import {
  avertissementsReservation,
  decrireSeance,
  lirePersonnes,
  meteoDeLaSeance,
  proteger,
  resultat,
  verifierProfil,
  type Dependances,
} from './commun.js';

export const NOM_OUTIL = OUTIL_MODIFIER_RESERVATION.nom;

/** Description lue par le modèle, partagée avec le back (@creno/shared). */
const DESCRIPTION = OUTIL_MODIFIER_RESERVATION.description;

/** Refus d'une règle métier : la raison et son explication, écrites par le code. */
interface RefusModification {
  readonly raison: RaisonRefusModification;
  readonly explication: string;
}

/** Pourquoi la réservation à remplacer ne peut plus l'être. */
const TEXTES_NON_MODIFIABLE: Record<RaisonNonAnnulable, string> = {
  seance_commencee: 'La séance de cette réservation a déjà commencé : elle ne peut plus être modifiée.',
  delai_depasse: `Cette réservation commence dans moins de ${DELAI_ANNULATION_HEURES} h : elle ne peut plus être modifiée.`,
};

/** Ce que le code lit avant de décider. */
interface Situation {
  /** La réservation à remplacer, si c'est bien une réservation active de la personne. */
  readonly ancienne: ReservationLue | undefined;
  /** Le nouveau créneau, s'il existe. */
  readonly creneau: CreneauLu | undefined;
  /** Les séances que la personne a réservées, l'ancienne comprise. */
  readonly reservees: readonly SeanceReservee[];
}

/** Décision du code, la même à blanc et après le clic. */
export type DecisionModification =
  | { readonly ok: true; readonly ancienne: ReservationLue; readonly creneau: CreneauLu }
  | { readonly ok: false; readonly refus: RefusModification };

/**
 * Applique les règles de la modification (SPEC.md, « Annuler et modifier »). Fonction pure, dans l'ordre :
 *
 * 1. La réservation à remplacer doit être une réservation active de la personne.
 * 2. Elle doit pouvoir être annulée : même règle que `annuler_reservation` (séance commencée ; 24 h pour un membre,
 *    jamais pour le responsable ; inscription d'office jusqu'au début).
 * 3. Le nouveau créneau doit exister et ne pas être celui déjà réservé.
 * 4. La nouvelle séance suit les règles de `reserver`. L'ancienne séance ne compte pas comme un chevauchement :
 *    elle va être annulée.
 */
export function deciderModification(situation: Situation, membre: MembreLu, instant: Date): DecisionModification {
  const { ancienne, creneau, reservees } = situation;
  if (ancienne === undefined) {
    return {
      ok: false,
      refus: { raison: 'reservation_introuvable', explication: 'Cette réservation ne fait pas partie de vos réservations actives.' },
    };
  }
  const raison = raisonNonAnnulable(ancienne, instant, membre.profil === 'responsable', DELAI_ANNULATION_HEURES);
  if (raison !== null) {
    return { ok: false, refus: { raison: 'plus_modifiable', explication: TEXTES_NON_MODIFIABLE[raison] } };
  }
  if (creneau === undefined) {
    return { ok: false, refus: CRENEAU_INTROUVABLE };
  }
  if (creneau.id === ancienne.creneauId) {
    return { ok: false, refus: { raison: 'meme_seance', explication: 'C’est déjà la séance de cette réservation.' } };
  }
  const autres = reservees.filter((seance) => seance.creneauId !== ancienne.creneauId);
  const refusReservation = deciderReservation(creneau, membre, autres, instant);
  return refusReservation === null ? { ok: true, ancienne, creneau } : { ok: false, refus: refusReservation };
}

/** Lit la réservation à remplacer, le nouveau créneau et les séances réservées, avec la base ou la transaction. */
async function lireSituation(db: Executeur, parametres: ModifierReservationParametres, membre: MembreLu): Promise<Situation> {
  const actives = await requetes.reservationsActivesDuMembre(db, membre.id);
  const creneau = await requetes.lireCreneau(db, parametres.creneauId);
  const reservees = await requetes.seancesReservees(db, membre.id);
  return { ancienne: actives.find((reservation) => reservation.id === parametres.reservationId), creneau, reservees };
}

/**
 * Remplace, ou vérifie à blanc, une réservation de la personne du jeton.
 *
 * Qui peut l'appeler : un membre, ou le responsable pour lui-même. Le paramètre `membreViseId` n'existe pas ici :
 * le schéma strict refuse tout membre glissé dans les paramètres.
 * Ce qu'il refuse : réservation qui n'est pas une réservation active de la personne, ou qui ne peut plus être annulée ;
 * même séance ; tout refus de `reserver` pour la nouvelle séance. Après un refus, l'ancienne réservation reste active.
 */
export async function modifierReservation(
  parametres: ModifierReservationParametres,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const interdit = await verifierProfil(NOM_OUTIL, identite, ['membre', 'responsable'], dependances);
  if (interdit !== null) {
    return interdit;
  }
  const personnes = await lirePersonnes(NOM_OUTIL, identite, undefined, dependances);
  if (!personnes.ok) {
    return personnes.refus;
  }
  return identite.origine === 'confirmation'
    ? modifierPourDeBon(parametres, personnes.acteur, identite, dependances)
    : verifierABlanc(parametres, personnes.acteur, identite, dependances);
}

/** Vérification à blanc : les règles, la météo et le résumé, sans aucune écriture. */
async function verifierABlanc(
  parametres: ModifierReservationParametres,
  membre: MembreLu,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const instant = maintenant();
  const decision = deciderModification(await lireSituation(dependances.db, parametres, membre), membre, instant);
  if (!decision.ok) {
    return refusee(parametres, decision.refus);
  }
  const meteo = await meteoDeLaSeance(decision.creneau, instant, identite, dependances);
  const donnees: ModifierReservationResultat = {
    statut: 'a_confirmer',
    reservationId: parametres.reservationId,
    creneauId: parametres.creneauId,
    resume: `Remplacer votre réservation ${decrireSeance(decision.ancienne)}\npar ${decrireSeance(decision.creneau)}.`,
    avertissements: avertissementsReservation(decision.creneau, instant, meteo, membre.profil === 'responsable'),
    raisonRefus: null,
    nouvelleReservationId: null,
  };
  return resultat(donnees);
}

/**
 * Écriture après le clic, dans une seule transaction : la personne puis le nouveau créneau sont verrouillés
 * (même ordre que `reserver`), tout est relu et revérifié, puis la nouvelle réservation est ajoutée et l'ancienne
 * annulée. Si l'une des deux écritures échoue, la transaction est défaite : l'ancienne réservation reste active.
 * L'e-mail part une fois la transaction validée, jamais avant.
 */
async function modifierPourDeBon(
  parametres: ModifierReservationParametres,
  membre: MembreLu,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const ecriture = await dansUneTransaction(
    dependances.db,
    async (client): Promise<{ donnees: ModifierReservationResultat; avis: Avis | null }> => {
      await requetes.verrouillerMembre(client, membre.id);
      await requetes.verrouillerCreneau(client, parametres.creneauId);
      const instant = maintenant();
      const decision = deciderModification(await lireSituation(client, parametres, membre), membre, instant);
      if (!decision.ok) {
        return { donnees: donneesRefus(parametres, decision.refus), avis: null };
      }

      const nouvelleReservationId = await requetes.ajouterReservation(client, {
        membreId: membre.id,
        creneauId: decision.creneau.id,
        origine: 'membre',
        reserveeA: instant,
      });
      const annulees = await requetes.annulerReservations(client, membre.id, [decision.ancienne.id]);
      if (annulees.length !== 1) {
        // Impossible sous le verrou de la personne ; si cela arrivait, la transaction est défaite.
        throw new Error('L’ancienne réservation n’a pas pu être annulée : modification abandonnée.');
      }
      const donnees: ModifierReservationResultat = {
        statut: 'modifiee',
        reservationId: parametres.reservationId,
        creneauId: parametres.creneauId,
        resume:
          `Réservation modifiée : ${decrireSeance(decision.creneau)}.\n` +
          `Ancienne réservation annulée : ${decrireSeance(decision.ancienne)}.`,
        avertissements: avertissementsReservation(decision.creneau, instant, null, membre.profil === 'responsable'),
        raisonRefus: null,
        nouvelleReservationId,
      };
      const avis: Avis = {
        membreId: membre.id,
        sorte: 'modification',
        modele: modeleModification(membre.nom, decision.ancienne, decision.creneau),
        siEchec: TEXTES_ECHEC_EMAIL.modification,
      };
      return { donnees, avis };
    },
  );
  return repondreApresEcriture(ecriture, identite, dependances);
}

/** Refus d'une règle métier : rien n'est écrit, l'ancienne réservation reste active. */
function donneesRefus(parametres: ModifierReservationParametres, refus: RefusModification): ModifierReservationResultat {
  return {
    statut: 'refusee',
    reservationId: parametres.reservationId,
    creneauId: parametres.creneauId,
    resume: refus.explication,
    avertissements: [],
    raisonRefus: refus.raison,
    nouvelleReservationId: null,
  };
}

/** Le même refus, comme réponse d'outil. */
function refusee(parametres: ModifierReservationParametres, refus: RefusModification): CallToolResult {
  return resultat(donneesRefus(parametres, refus));
}

/** Inscrit l'outil sur le serveur MCP de la requête, pour la personne du jeton. */
export function enregistrerModifierReservation(serveur: McpServer, identite: Identite, dependances: Dependances): void {
  serveur.registerTool(
    NOM_OUTIL,
    {
      title: 'Modifier une réservation',
      description: DESCRIPTION,
      inputSchema: modifierReservationParametresSchema,
      outputSchema: modifierReservationResultatSchema,
    },
    (parametres) => proteger(NOM_OUTIL, identite, dependances, () => modifierReservation(parametres, identite, dependances)),
  );
}
