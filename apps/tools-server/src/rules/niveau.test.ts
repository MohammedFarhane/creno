/** Tests de la règle du niveau requis (SPEC.md, « Règles métier », Réserver). */
import { describe, expect, it } from 'vitest';
import { niveauSuffisant } from './niveau.js';

describe('niveauSuffisant', () => {
  it('accepte le niveau exact', () => {
    expect(niveauSuffisant('debutant', 'debutant')).toBe(true);
    expect(niveauSuffisant('intermediaire', 'intermediaire')).toBe(true);
    expect(niveauSuffisant('professionnel', 'professionnel')).toBe(true);
  });

  it('accepte un niveau supérieur : le niveau requis est un minimum', () => {
    expect(niveauSuffisant('intermediaire', 'debutant')).toBe(true);
    expect(niveauSuffisant('professionnel', 'debutant')).toBe(true);
    expect(niveauSuffisant('professionnel', 'intermediaire')).toBe(true);
  });

  it('refuse un niveau inférieur', () => {
    expect(niveauSuffisant('debutant', 'intermediaire')).toBe(false);
    expect(niveauSuffisant('debutant', 'professionnel')).toBe(false);
    expect(niveauSuffisant('intermediaire', 'professionnel')).toBe(false);
  });
});
