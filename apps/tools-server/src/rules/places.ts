/**
 * Règle métier : places restantes d'un créneau.
 * SPEC.md, « Règles métier », Réserver : places libres = nombre de places − réservations actives.
 */

/**
 * Calcule les places restantes d'un créneau.
 *
 * Le nombre n'est jamais stocké en base : il est recalculé à chaque lecture, pour ne jamais
 * afficher une valeur périmée. Il ne descend pas sous zéro : si le responsable réduit le nombre
 * de places sous le nombre d'inscrits, la séance est simplement complète.
 *
 * @param nombrePlaces places prévues par le responsable.
 * @param reservationsActives réservations au statut « active » sur ce créneau.
 */
export function placesRestantes(nombrePlaces: number, reservationsActives: number): number {
  return Math.max(0, nombrePlaces - reservationsActives);
}
