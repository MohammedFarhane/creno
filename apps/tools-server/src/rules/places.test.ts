/** Tests de la règle des places restantes (SPEC.md, « Règles métier », Réserver). */
import { describe, expect, it } from 'vitest';
import { placesRestantes } from './places.js';

describe('placesRestantes', () => {
  it('soustrait les réservations actives du nombre de places', () => {
    expect(placesRestantes(8, 0)).toBe(8);
    expect(placesRestantes(8, 5)).toBe(3);
  });

  it('vaut zéro quand la séance est complète', () => {
    expect(placesRestantes(8, 8)).toBe(0);
  });

  it('ne descend jamais sous zéro', () => {
    expect(placesRestantes(6, 8)).toBe(0);
  });
});
