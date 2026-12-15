/**
 * Règles métier de l'annulation : une réservation peut-elle encore être annulée, et par qui ? Et, pour
 * `annuler_reservation`, lesquelles des réservations demandées le seront.
 * SPEC.md, « Règles métier », Annuler et modifier (décisions du 10 et du 14 décembre 2026).
 * Fonctions pures : l'instant présent, le délai et les réservations sont passés en paramètres.
 */
import {
  TOUTES_LES_RESERVATIONS,
  type AnnulerReservationParametres,
  type OrigineReservation,
  type RaisonRefusAnnulation,
} from '@creno/shared';
import { DELAI_ANNULATION_HEURES } from '../config/settings.js';
import type { ReservationLue } from '../db/requetes.js';
import { commenceDansMoinsDe, estCommencee } from './delais.js';

/** Pourquoi une réservation ne peut plus être annulée. */
export type RaisonNonAnnulable = 'seance_commencee' | 'delai_depasse';

/**
 * Dit pourquoi une réservation ne peut plus être annulée, ou null si elle peut l'être. Dans l'ordre :
 *
 * 1. Une séance commencée ne s'annule plus, pour personne.
 * 2. Le responsable n'est jamais tenu par les 24 h, ni pour ses réservations, ni pour celles d'un membre.
 * 3. Une inscription d'office reste annulable jusqu'au début de la séance. Elle était prévue pour le remplacement
 *    pour météo (étape 6, non construite) : aujourd'hui, aucun code n'en crée, seuls les tests en écrivent.
 * 4. Sinon, un membre annule au plus tard 24 h avant le début.
 *
 * La règle « réservation prise à moins de 24 h : non annulable » ne demande pas de calcul à part :
 * une réservation prise moins de 24 h avant le début reste, à tout instant qui suit, à moins de 24 h
 * du début. Le point 4 la couvre déjà, et la date de réservation n'entre pas dans le calcul.
 *
 * @param parLeResponsable vrai quand la personne qui agit (celle du jeton) est le responsable.
 * @param delaiHeures le délai, lu dans les réglages (`DELAI_ANNULATION_HEURES`).
 */
export function raisonNonAnnulable(
  reservation: { readonly debut: Date; readonly origine: OrigineReservation },
  instant: Date,
  parLeResponsable: boolean,
  delaiHeures: number,
): RaisonNonAnnulable | null {
  if (estCommencee(reservation.debut, instant)) {
    return 'seance_commencee';
  }
  if (parLeResponsable || reservation.origine === 'office') {
    return null;
  }
  return commenceDansMoinsDe(reservation.debut, instant, delaiHeures) ? 'delai_depasse' : null;
}

/** Ce que la personne demande d'annuler : une liste précise, ou « toutes ». */
export type Choix = AnnulerReservationParametres['reservations'];

/** Une réservation demandée qui ne peut plus être annulée, et pourquoi. */
export interface Bloquee {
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
