/**
 * Règles métier liées à l'heure : séance commencée, séance dans moins de 24 h.
 * SPEC.md, « Règles métier », Réserver et Annuler et modifier.
 * L'instant présent est passé en paramètre : l'outil le lit une seule fois dans l'horloge,
 * et toutes les règles d'une même demande jugent donc le même instant.
 */

/** Durées en millisecondes, l'unité des dates de JavaScript. */
export const MS_PAR_MINUTE = 60_000;
export const MS_PAR_HEURE = 60 * MS_PAR_MINUTE;
export const MS_PAR_JOUR = 24 * MS_PAR_HEURE;

/**
 * Dit si une séance a commencé. Une séance commencée ne se réserve plus.
 * À l'heure exacte du début, la séance est commencée.
 */
export function estCommencee(debut: Date, maintenant: Date): boolean {
  return debut.getTime() <= maintenant.getTime();
}

/**
 * Dit si une séance est terminée. Une réservation dont la séance est terminée n'est plus listée
 * (SPEC.md, « Outils », décision du 14 décembre 2026). À l'heure exacte de la fin, la séance est terminée.
 */
export function estTerminee(fin: Date, maintenant: Date): boolean {
  return fin.getTime() <= maintenant.getTime();
}

/**
 * Dit si une séance commence dans strictement moins d'un certain nombre d'heures.
 *
 * Sert au délai de 24 h : une réservation prise à moins de 24 h n'est pas annulable, et une
 * annulation est possible au plus tard 24 h avant. À exactement 24 h, on n'est pas « à moins de 24 h ».
 *
 * @param heures le délai, lu dans les réglages (`DELAI_ANNULATION_HEURES`).
 */
export function commenceDansMoinsDe(debut: Date, maintenant: Date, heures: number): boolean {
  return debut.getTime() - maintenant.getTime() < heures * MS_PAR_HEURE;
}
