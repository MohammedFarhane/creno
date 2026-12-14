/**
 * Outil `annuler_reservation` : annuler une, plusieurs ou toutes les réservations à venir de la personne du jeton,
 * ou, pour le responsable, d'un membre. Origine `confirmation` (bouton « Confirmer ») : revérifie tout, écrit, puis envoie
 * l'e-mail : confirmation à la personne, ou avis au membre quand le responsable a annulé pour lui.
 * Toute autre origine : vérification à blanc. SPEC.md, « Annuler et modifier » (décisions du 10 et du 14 décembre 2026).
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { decrireHoraire, maintenant, type Identite } from '@creno/server-kit';
import {
  annulerReservationParametresSchema,
  annulerReservationResultatSchema,
  OUTIL_ANNULER_RESERVATION,
  TOUTES_LES_RESERVATIONS,
  type AnnulerReservationParametres,
  type AnnulerReservationResultat,
  type MembreVise,
  type RaisonRefusAnnulation,
} from '@creno/shared';
import { DELAI_ANNULATION_HEURES } from '../config/settings.js';
import { dansUneTransaction } from '../db/pool.js';
import * as requetes from '../db/requetes.js';
import type { MembreLu, ReservationLue } from '../db/requetes.js';
import { repondreApresEcriture, TEXTES_ECHEC_EMAIL, type Avis } from '../mail/envoyer.js';
import { modeleAnnulation, modeleAvisAnnulation } from '../mail/modeles.js';
import { raisonNonAnnulable, type RaisonNonAnnulable } from '../rules/annulation.js';
import { estCommencee } from '../rules/delais.js';
import {
  decrireSeance,
  lirePersonnes,
  proteger,
  resultat,
  TEXTES_NON_ANNULABLE,
  verifierProfil,
  type Dependances,
} from './commun.js';

export const NOM_OUTIL = OUTIL_ANNULER_RESERVATION.nom;

/** Description lue par le modèle, partagée avec le back (@creno/shared). */
const DESCRIPTION = `${OUTIL_ANNULER_RESERVATION.description} ${OUTIL_ANNULER_RESERVATION.complementResponsable}`;

/** Ce que la personne demande d'annuler : une liste précise, ou « toutes ». */
type Choix = AnnulerReservationParametres['reservations'];

/** Une réservation demandée qui ne peut plus être annulée, et pourquoi. */
interface Bloquee {
  readonly reservation: ReservationLue;
  readonly raison: RaisonNonAnnulable;
}

/** Décision du code, la même à blanc et après le clic. */
export type DecisionAnnulation =
  | { readonly ok: true; readonly annulables: readonly ReservationLue[]; readonly bloquees: readonly Bloquee[] }
  | { readonly ok: false; readonly raison: RaisonRefusAnnulation; readonly bloquees: readonly Bloquee[] };

/**
 * Applique les règles d'annulation à ce que la personne a choisi (SPEC.md, « Annuler et modifier »).
 * Fonction pure : elle reçoit les réservations actives du membre concerné et ne lit rien elle-même.
 *
 * - « toutes » : les réservations dont la séance n'a pas commencé.
 * - Liste précise : chaque identifiant doit être une réservation active du membre concerné. Sinon, rien n'est
 *   annulé : c'est une erreur du modèle ou une tentative de toucher à la réservation d'un autre.
 * - Celles qui ne peuvent plus être annulées sont mises à part, et seules les autres le seront. Si aucune ne
 *   peut l'être, la demande est refusée.
 *
 * @param parLeResponsable vrai quand la personne du jeton est le responsable : les 24 h ne s'appliquent pas.
 */
export function deciderAnnulation(
  choix: Choix,
  actives: readonly ReservationLue[],
  instant: Date,
  parLeResponsable: boolean,
): DecisionAnnulation {
  let demandees: ReservationLue[];
  if (choix === TOUTES_LES_RESERVATIONS) {
    demandees = actives.filter((reservation) => !estCommencee(reservation.debut, instant));
    if (demandees.length === 0) {
      return { ok: false, raison: 'aucune_reservation', bloquees: [] };
    }
  } else {
    const ids = new Set(choix);
    demandees = actives.filter((reservation) => ids.has(reservation.id));
    if (demandees.length !== ids.size) {
      return { ok: false, raison: 'reservation_introuvable', bloquees: [] };
    }
  }

  const annulables: ReservationLue[] = [];
  const bloquees: Bloquee[] = [];
  for (const reservation of demandees) {
    const raison = raisonNonAnnulable(reservation, instant, parLeResponsable, DELAI_ANNULATION_HEURES);
    if (raison === null) {
      annulables.push(reservation);
    } else {
      bloquees.push({ reservation, raison });
    }
  }
  return annulables.length === 0 ? { ok: false, raison: 'plus_annulable', bloquees } : { ok: true, annulables, bloquees };
}

/**
 * Annule, ou vérifie à blanc, les réservations choisies.
 *
 * Qui peut l'appeler : un membre, pour lui-même ; le responsable, pour lui-même ou pour un membre (`membreViseId`).
 * Ce qu'il refuse : un membre qui donne `membreViseId` ; une réservation qui n'est pas une réservation active du
 * membre concerné ; une séance commencée ; pour un membre, une séance qui commence dans moins de 24 h
 * (sauf inscription d'office). Le responsable n'est jamais tenu par les 24 h.
 */
export async function annulerReservation(
  parametres: AnnulerReservationParametres,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const interdit = await verifierProfil(NOM_OUTIL, identite, ['membre', 'responsable'], dependances);
  if (interdit !== null) {
    return interdit;
  }
  const personnes = await lirePersonnes(NOM_OUTIL, identite, parametres.membreViseId, dependances);
  if (!personnes.ok) {
    return personnes.refus;
  }
  const { acteur, cible, pourUnMembre } = personnes;
  const contexte: Contexte = {
    cible,
    membreVise: pourUnMembre ? { id: cible.id, nom: cible.nom } : null,
    parLeResponsable: acteur.profil === 'responsable',
  };
  return identite.origine === 'confirmation'
    ? annulerPourDeBon(parametres.reservations, contexte, identite, dependances)
    : verifierABlanc(parametres.reservations, contexte, dependances);
}

/** Ce que les deux étapes ont besoin de savoir sur les personnes. */
interface Contexte {
  /** Le membre dont les réservations sont annulées. */
  readonly cible: MembreLu;
  /** Le même, quand le responsable agit pour un membre ; vide quand la personne agit pour elle-même. */
  readonly membreVise: MembreVise | null;
  readonly parLeResponsable: boolean;
}

/** Vérification à blanc : les règles et le résumé, sans aucune écriture. */
async function verifierABlanc(choix: Choix, contexte: Contexte, dependances: Dependances): Promise<CallToolResult> {
  const instant = maintenant();
  const actives = await requetes.reservationsActivesDuMembre(dependances.db, contexte.cible.id);
  const decision = deciderAnnulation(choix, actives, instant, contexte.parLeResponsable);
  if (!decision.ok) {
    return refusee(decision, contexte);
  }
  const donnees: AnnulerReservationResultat = {
    statut: 'a_confirmer',
    membreVise: contexte.membreVise,
    reservationIds: decision.annulables.map((reservation) => reservation.id),
    resume: resumer('a_confirmer', decision.annulables, contexte.membreVise),
    avertissements: decision.bloquees.map(avertissement),
    raisonRefus: null,
  };
  return resultat(donnees);
}

/**
 * Écriture après le clic : dans une transaction, avec le membre concerné verrouillé, les réservations sont relues
 * et les règles revérifiées avant d'écrire. Une séance a pu passer sous les 24 h, ou une réservation être déjà
 * annulée, entre la proposition et le clic. Le même verrou que `reserver` : une réservation et une annulation
 * du même membre passent l'une après l'autre. L'e-mail part une fois la transaction validée, jamais avant ;
 * il va toujours au membre dont les réservations sont annulées, jamais au responsable.
 */
async function annulerPourDeBon(
  choix: Choix,
  contexte: Contexte,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const ecriture = await dansUneTransaction(
    dependances.db,
    async (client): Promise<{ donnees: AnnulerReservationResultat; avis: Avis | null }> => {
      await requetes.verrouillerMembre(client, contexte.cible.id);
      const instant = maintenant();
      const actives = await requetes.reservationsActivesDuMembre(client, contexte.cible.id);
      const decision = deciderAnnulation(choix, actives, instant, contexte.parLeResponsable);
      if (!decision.ok) {
        return { donnees: donneesRefus(decision, contexte), avis: null };
      }
      const ids = await requetes.annulerReservations(
        client,
        contexte.cible.id,
        decision.annulables.map((reservation) => reservation.id),
      );
      const donnees: AnnulerReservationResultat = {
        statut: 'annulees',
        membreVise: contexte.membreVise,
        reservationIds: ids,
        resume: resumer('annulees', decision.annulables, contexte.membreVise),
        avertissements: decision.bloquees.map(avertissement),
        raisonRefus: null,
      };
      return { donnees, avis: avisAnnulation(decision.annulables, contexte) };
    },
  );
  return repondreApresEcriture(ecriture, identite, dependances);
}

/**
 * L'e-mail d'une annulation réussie : une confirmation quand la personne annule les siennes, un avis au membre
 * quand le responsable annule pour lui (décision du 14 décembre 2026). Le destinataire est toujours le membre concerné.
 */
function avisAnnulation(annulees: readonly ReservationLue[], contexte: Contexte): Avis {
  const nombre = annulees.length;
  if (contexte.membreVise === null) {
    return {
      membreId: contexte.cible.id,
      sorte: 'annulation',
      modele: modeleAnnulation(contexte.cible.nom, annulees),
      siEchec: TEXTES_ECHEC_EMAIL.annulation(nombre),
    };
  }
  return {
    membreId: contexte.cible.id,
    sorte: 'avis_annulation',
    modele: modeleAvisAnnulation(contexte.cible.nom, annulees),
    siEchec: TEXTES_ECHEC_EMAIL.avisAnnulation(contexte.cible.nom, nombre),
  };
}

/**
 * Résumé écrit par le code. Une réservation : sur une ligne. Plusieurs : une ligne par séance.
 * « Annuler votre réservation : … », « Annuler les 2 réservations de Léa Martin : … », « Annulé : … ».
 */
function resumer(statut: 'a_confirmer' | 'annulees', reservations: readonly ReservationLue[], membreVise: MembreVise | null): string {
  const nombre = reservations.length;
  let debut: string;
  if (statut === 'a_confirmer') {
    if (membreVise === null) {
      debut = nombre === 1 ? 'Annuler votre réservation' : `Annuler vos ${nombre} réservations`;
    } else {
      debut = nombre === 1 ? `Annuler la réservation de ${membreVise.nom}` : `Annuler les ${nombre} réservations de ${membreVise.nom}`;
    }
  } else {
    const pour = membreVise === null ? '' : ` pour ${membreVise.nom}`;
    debut = nombre === 1 ? `Annulé${pour}` : `${nombre} réservations annulées${pour}`;
  }
  return nombre === 1
    ? `${debut} : ${decrireSeance(reservations[0] as ReservationLue)}.`
    : `${debut} :\n${reservations.map((reservation) => `- ${decrireSeance(reservation)}`).join('\n')}`;
}

/** Une réservation demandée qui reste : « « Mur du samedi soir », samedi 12 décembre 2026, de 18:00 à 20:00 : … ». */
function avertissement({ reservation, raison }: Bloquee): string {
  return `« ${reservation.titre} », ${decrireHoraire(reservation.debut, reservation.fin)} : ${TEXTES_NON_ANNULABLE[raison]}.`;
}

/** Refus d'une règle métier, avec son explication écrite par le code. Rien n'est écrit. */
function refusee(decision: Extract<DecisionAnnulation, { ok: false }>, contexte: Contexte): CallToolResult {
  return resultat(donneesRefus(decision, contexte));
}

/** Les données du même refus. */
function donneesRefus(decision: Extract<DecisionAnnulation, { ok: false }>, contexte: Contexte): AnnulerReservationResultat {
  const explications: Record<RaisonRefusAnnulation, string> = {
    reservation_introuvable:
      contexte.membreVise === null
        ? 'Cette demande vise une réservation qui ne fait pas partie de vos réservations actives. Rien n’est annulé.'
        : `Cette demande vise une réservation qui n’est pas une réservation active de ${contexte.membreVise.nom}. Rien n’est annulé.`,
    aucune_reservation:
      contexte.membreVise === null
        ? 'Vous n’avez aucune réservation à venir.'
        : `${contexte.membreVise.nom} n’a aucune réservation à venir.`,
    plus_annulable:
      decision.bloquees.length === 1
        ? 'Cette réservation ne peut plus être annulée.'
        : 'Aucune de ces réservations ne peut plus être annulée.',
  };
  const donnees: AnnulerReservationResultat = {
    statut: 'refusee',
    membreVise: contexte.membreVise,
    reservationIds: [],
    resume: explications[decision.raison],
    avertissements: decision.bloquees.map(avertissement),
    raisonRefus: decision.raison,
  };
  return donnees;
}

/** Inscrit l'outil sur le serveur MCP de la requête, pour la personne du jeton. */
export function enregistrerAnnulerReservation(serveur: McpServer, identite: Identite, dependances: Dependances): void {
  serveur.registerTool(
    NOM_OUTIL,
    {
      title: 'Annuler des réservations',
      description: DESCRIPTION,
      inputSchema: annulerReservationParametresSchema,
      outputSchema: annulerReservationResultatSchema,
    },
    (parametres) => proteger(NOM_OUTIL, identite, dependances, () => annulerReservation(parametres, identite, dependances)),
  );
}
