/**
 * Règle métier : deux séances réservées par un même membre ne peuvent pas se chevaucher.
 * SPEC.md, « Règles métier », Réserver.
 */

/** Une période avec un début et une fin. */
export interface Periode {
  readonly debut: Date;
  readonly fin: Date;
}

/**
 * Dit si deux séances se chevauchent : l'une commence avant la fin de l'autre.
 *
 * Deux séances qui se touchent (l'une finit à l'heure où l'autre commence) ne se chevauchent pas :
 * d'où les comparaisons strictes.
 */
export function seChevauchent(a: Periode, b: Periode): boolean {
  return a.debut < b.fin && b.debut < a.fin;
}

/**
 * Cherche, parmi les séances déjà réservées, la première qui chevauche la séance demandée.
 *
 * @returns la séance en conflit, pour que le refus puisse la nommer ; `undefined` s'il n'y en a pas.
 */
export function premierChevauchement<T extends Periode>(demandee: Periode, reservees: readonly T[]): T | undefined {
  return reservees.find((seance) => seChevauchent(demandee, seance));
}
