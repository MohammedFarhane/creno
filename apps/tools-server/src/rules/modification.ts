/**
 * Règle métier de la modification d'une réservation : la remplacer par une autre séance, dans l'ordre de la SPEC
 * (« Règles métier », Annuler et modifier, décisions du 10 et du 14 décembre 2026). La réservation à remplacer suit
 * la règle d'annulation, la nouvelle séance suit les règles de réservation. Fonction pure : elle ne lit rien elle-même.
 */
import type { RaisonRefusModification } from '@creno/shared';
import { DELAI_ANNULATION_HEURES } from '../config/settings.js';
import type { CreneauLu, MembreLu, ReservationLue, SeanceReservee } from '../db/requetes.js';
import { raisonNonAnnulable, type RaisonNonAnnulable } from './annulation.js';
import { CRENEAU_INTROUVABLE, deciderReservation } from './reservation.js';

/** Refus d'une règle métier : la raison et son explication, écrites par le code. */
export interface RefusModification {
  readonly raison: RaisonRefusModification;
  readonly explication: string;
}

/** Pourquoi la réservation à remplacer ne peut plus l'être. */
const TEXTES_NON_MODIFIABLE: Record<RaisonNonAnnulable, string> = {
  seance_commencee: 'La séance de cette réservation a déjà commencé : elle ne peut plus être modifiée.',
  delai_depasse: `Cette réservation commence dans moins de ${DELAI_ANNULATION_HEURES} h : elle ne peut plus être modifiée.`,
};

/** Ce que le code lit avant de décider. */
export interface Situation {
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
      refus: { raison: 'reservation_introuvable', explication: 'Cette réservation ne fait pas partie de tes réservations actives.' },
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
