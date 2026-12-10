/**
 * Outil `reserver` : réserver une séance pour le membre du jeton. Profil : membre seulement.
 * Origine `confirmation` (bouton « Confirmer ») : revérifie tout, puis écrit. Toute autre origine :
 * vérification à blanc, rien n'est écrit (SPEC.md, « Architecture », point 7, et « Validation humaine »).
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { decrireHoraire, maintenant, type Identite } from '@creno/server-kit';
import {
  LIBELLES_CRITERE_METEO,
  LIBELLES_ESPACE,
  LIBELLES_NIVEAU,
  LIBELLES_TYPE_CRENEAU,
  reserverParametresSchema,
  reserverResultatSchema,
  type MeteoAffichee,
  type RaisonRefusReservation,
  type ReserverParametres,
  type ReserverResultat,
} from '@creno/shared';
import { DELAI_ANNULATION_HEURES } from '../config/settings.js';
import { dansUneTransaction } from '../db/pool.js';
import * as requetes from '../db/requetes.js';
import type { CreneauLu, MembreLu, SeanceReservee } from '../db/requetes.js';
import { premierChevauchement } from '../rules/chevauchement.js';
import { commenceDansMoinsDe, estCommencee } from '../rules/delais.js';
import { estExterieur } from '../rules/meteo.js';
import { niveauSuffisant } from '../rules/niveau.js';
import { placesRestantes } from '../rules/places.js';
import { meteoDesSeances } from '../weather/meteo-seances.js';
import { journaliser, proteger, refus, resultat, verifierProfil, type Dependances } from './commun.js';

export const NOM_OUTIL = 'reserver';

const DESCRIPTION =
  'Prépare la réservation d’un créneau pour la personne connectée. Rien n’est écrit : le serveur vérifie ' +
  'les règles et rend un résumé, puis la personne confirme elle-même par un bouton. Si la réservation est ' +
  'refusée, explique la raison donnée et propose d’autres créneaux.';

/** Refus d'une règle métier : la raison et son explication, écrites par le code. */
interface RefusReservation {
  readonly raison: RaisonRefusReservation;
  readonly explication: string;
}

const INTROUVABLE: RefusReservation = { raison: 'creneau_introuvable', explication: 'Ce créneau n’existe pas.' };

/**
 * Applique les règles de réservation, dans l'ordre (SPEC.md, « Règles métier », Réserver).
 * Fonction pure : elle reçoit tout ce qu'il faut et ne lit rien elle-même.
 * @returns le premier refus, ou null si la réservation est permise.
 */
export function deciderReservation(
  creneau: CreneauLu,
  membre: MembreLu,
  reservees: readonly SeanceReservee[],
  instant: Date,
): RefusReservation | null {
  if (creneau.statut !== 'ouvert') {
    return { raison: 'creneau_annule', explication: 'Ce créneau est annulé.' };
  }
  if (estCommencee(creneau.debut, instant)) {
    return { raison: 'seance_commencee', explication: 'Cette séance a déjà commencé : elle ne se réserve plus.' };
  }
  if (membre.niveau === null || !niveauSuffisant(membre.niveau, creneau.niveauRequis)) {
    const niveau = membre.niveau === null ? 'non défini' : LIBELLES_NIVEAU[membre.niveau];
    return {
      raison: 'niveau_insuffisant',
      explication: `Cette séance demande le niveau ${LIBELLES_NIVEAU[creneau.niveauRequis]} au minimum ; votre niveau est ${niveau}.`,
    };
  }
  if (reservees.some((seance) => seance.creneauId === creneau.id)) {
    return { raison: 'deja_reserve', explication: 'Vous avez déjà réservé cette séance.' };
  }
  if (placesRestantes(creneau.nombrePlaces, creneau.reservationsActives) === 0) {
    return { raison: 'complet', explication: 'Cette séance est complète.' };
  }
  const conflit = premierChevauchement(creneau, reservees);
  if (conflit !== undefined) {
    return {
      raison: 'chevauchement',
      explication: `Vous avez déjà une séance à ce moment-là : « ${conflit.titre} », ${decrireHoraire(conflit.debut, conflit.fin)}.`,
    };
  }
  return null;
}

/** Résumé écrit par le code, que la personne confirme : « Réserver « Grimpe libre » (séance libre), … ». */
function decrireSeance(creneau: CreneauLu): string {
  return (
    `« ${creneau.titre} » (${LIBELLES_TYPE_CRENEAU[creneau.type].toLowerCase()}), ` +
    `${decrireHoraire(creneau.debut, creneau.fin)}, ${creneau.site}, ${LIBELLES_ESPACE[creneau.espace].toLowerCase()}`
  );
}

/** Avertissements montrés avant la confirmation (SPEC.md, « Annuler et modifier » et « Météo dans le chat »). */
function avertissements(creneau: CreneauLu, instant: Date, meteo: MeteoAffichee | null): string[] {
  const liste: string[] = [];
  if (commenceDansMoinsDe(creneau.debut, instant, DELAI_ANNULATION_HEURES)) {
    liste.push(
      `Cette séance commence dans moins de ${DELAI_ANNULATION_HEURES} h : une fois confirmée, la réservation ne pourra plus être annulée.`,
    );
  }
  if (meteo?.verdict === 'mauvaise') {
    const critere = meteo.critereEnCause === null ? '' : ` (${LIBELLES_CRITERE_METEO[meteo.critereEnCause].toLowerCase()})`;
    liste.push(`Météo à risque${critere} : la séance pourrait être remplacée par une séance en salle.`);
  }
  if (meteo?.verdict === 'trop_lointaine') {
    liste.push('Trop tôt pour une prévision : la séance peut changer selon la météo, et vous serez prévenu.');
  }
  if (meteo?.verdict === 'inconnue') {
    liste.push('La météo n’est pas connue pour le moment.');
  }
  return liste;
}

function refusee(creneauId: number, refusRegle: RefusReservation): CallToolResult {
  const donnees: ReserverResultat = {
    statut: 'refusee',
    creneauId,
    resume: refusRegle.explication,
    avertissements: [],
    raisonRefus: refusRegle.raison,
    reservationId: null,
  };
  return resultat(donnees);
}

/**
 * Réserve, ou vérifie à blanc, un créneau pour le membre du jeton.
 *
 * Qui peut l'appeler : un membre. Le responsable ne réserve pas (refus, ligne au journal).
 * Ce qu'il refuse : créneau introuvable ou annulé, séance commencée, niveau insuffisant, déjà réservé,
 * séance complète, chevauchement. L'identité vient du jeton : le modèle ne peut pas désigner un autre membre.
 */
export async function reserver(
  parametres: ReserverParametres,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const interdit = await verifierProfil(NOM_OUTIL, identite, ['membre'], dependances);
  if (interdit !== null) {
    return interdit;
  }
  const membre = await requetes.lireMembre(dependances.db, identite.membreId);
  if (membre === undefined || membre.profil !== 'membre') {
    await journaliser(dependances, identite, 'refus_garde_fou', { garde: 'membre_inconnu', outil: NOM_OUTIL });
    return refus('Membre inconnu.');
  }
  return identite.origine === 'confirmation'
    ? reserverPourDeBon(parametres.creneauId, membre, dependances)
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
    return refusee(creneauId, INTROUVABLE);
  }
  const reservees = await requetes.seancesReservees(dependances.db, membre.id);
  const refusRegle = deciderReservation(creneau, membre, reservees, instant);
  if (refusRegle !== null) {
    return refusee(creneauId, refusRegle);
  }

  const meteo = estExterieur(creneau.espace)
    ? ((
        await meteoDesSeances([creneau], dependances.meteo, instant, (raison, coordonnees) =>
          journaliser(dependances, identite, 'erreur', { source: 'open-meteo', raison, coordonnees }),
        )
      ).get(creneau.id) ?? null)
    : null;
  const donnees: ReserverResultat = {
    statut: 'a_confirmer',
    creneauId,
    resume: `Réserver ${decrireSeance(creneau)}.`,
    avertissements: avertissements(creneau, instant, meteo),
    raisonRefus: null,
    reservationId: null,
  };
  return resultat(donnees);
}

/**
 * Écriture après le clic : dans une transaction, avec le membre puis le créneau verrouillés,
 * toutes les règles sont revérifiées avant l'ajout. La place a pu être prise entre-temps.
 * Open-Meteo n'est pas appelé ici : on ne fait pas attendre une transaction qui tient des verrous.
 */
async function reserverPourDeBon(creneauId: number, membre: MembreLu, dependances: Dependances): Promise<CallToolResult> {
  return dansUneTransaction(dependances.db, async (client) => {
    await requetes.verrouillerMembre(client, membre.id);
    await requetes.verrouillerCreneau(client, creneauId);
    const instant = maintenant();
    const creneau = await requetes.lireCreneau(client, creneauId);
    if (creneau === undefined) {
      return refusee(creneauId, INTROUVABLE);
    }
    const reservees = await requetes.seancesReservees(client, membre.id);
    const refusRegle = deciderReservation(creneau, membre, reservees, instant);
    if (refusRegle !== null) {
      return refusee(creneauId, refusRegle);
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
      avertissements: avertissements(creneau, instant, null),
      raisonRefus: null,
      reservationId,
    };
    return resultat(donnees);
  });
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
