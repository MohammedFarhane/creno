/**
 * Règle métier de l'annulation : une réservation peut-elle encore être annulée, et par qui ?
 * SPEC.md, « Règles métier », Annuler et modifier (décisions du 10 et du 14 décembre 2026).
 * Fonction pure : l'instant présent et le délai sont passés en paramètres.
 */
import type { OrigineReservation } from '@creno/shared';
import { commenceDansMoinsDe, estCommencee } from './delais.js';

/** Pourquoi une réservation ne peut plus être annulée. */
export type RaisonNonAnnulable = 'seance_commencee' | 'delai_depasse';

/**
 * Dit pourquoi une réservation ne peut plus être annulée, ou null si elle peut l'être. Dans l'ordre :
 *
 * 1. Une séance commencée ne s'annule plus, pour personne.
 * 2. Le responsable n'est jamais tenu par les 24 h, ni pour ses réservations, ni pour celles d'un membre.
 * 3. Une inscription d'office (remplacement pour météo) reste annulable jusqu'au début de la séance.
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
