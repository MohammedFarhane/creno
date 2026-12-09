/**
 * L'horloge de Créno : le seul endroit où le code serveur lit l'heure.
 * En production, elle donne l'heure du système ; dans les tests, on la fige et on l'avance à la main.
 * SPEC.md, « Règles à ne jamais enfreindre » n° 10 et « Conditions de test » (horloge fixe).
 */

/** Instant figé, en millisecondes depuis 1970, ou null quand l'horloge suit le système. */
let instantFige: number | null = null;

/**
 * Renvoie l'instant présent.
 *
 * Tout calcul qui dépend de l'heure (délai de 24 h, expiration d'un jeton ou d'une action,
 * séance commencée, jour en cours) doit passer par cette fonction, jamais par `new Date()`
 * ou `Date.now()`. Sinon les tests ne peuvent pas fixer l'heure et deviennent instables.
 */
export function maintenant(): Date {
  return instantFige === null ? new Date() : new Date(instantFige);
}

/**
 * Fige l'horloge sur un instant donné. Réservé aux tests.
 * @param instant date, ou chaîne ISO 8601 avec décalage horaire (par exemple « 2026-12-12T10:00:00+01:00 »).
 * @throws Error si l'instant n'est pas une date valide.
 */
export function figerHorloge(instant: Date | string): void {
  const millisecondes = new Date(instant).getTime();
  if (Number.isNaN(millisecondes)) {
    throw new Error(`Instant invalide pour l'horloge : ${String(instant)}`);
  }
  instantFige = millisecondes;
}

/**
 * Avance l'horloge figée d'une durée donnée. Réservé aux tests (par exemple : 61 secondes pour expirer un jeton).
 * @param millisecondes durée positive.
 * @throws Error si l'horloge n'est pas figée, ou si la durée est négative.
 */
export function avancerHorloge(millisecondes: number): void {
  if (instantFige === null) {
    throw new Error("L'horloge doit être figée avant d'être avancée.");
  }
  if (millisecondes < 0) {
    throw new Error("L'horloge ne recule pas.");
  }
  instantFige += millisecondes;
}

/** Rend l'horloge au système. À appeler après chaque test qui l'a figée. */
export function retablirHorloge(): void {
  instantFige = null;
}
