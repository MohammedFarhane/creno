/** Tests de la règle du niveau requis (SPEC.md, « Règles métier », Réserver). */
import { describe, expect, it } from 'vitest';
import { niveauPermis, niveauSuffisant } from './niveau.js';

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

describe('niveauPermis', () => {
  it('un membre : le niveau requis est un minimum', () => {
    expect(niveauPermis({ profil: 'membre', niveau: 'intermediaire' }, 'debutant')).toBe(true);
    expect(niveauPermis({ profil: 'membre', niveau: 'intermediaire' }, 'professionnel')).toBe(false);
  });

  it('un membre sans niveau ne réserve rien', () => {
    expect(niveauPermis({ profil: 'membre', niveau: null }, 'debutant')).toBe(false);
  });

  it('le responsable, sans niveau, réserve tout créneau, même de niveau professionnel', () => {
    expect(niveauPermis({ profil: 'responsable', niveau: null }, 'professionnel')).toBe(true);
  });
});
