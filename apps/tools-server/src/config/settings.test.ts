/**
 * Les seuils météo existent en deux endroits : settings.ts (le code) et le jeu fixe des tests.
 * Ce test vérifie qu'ils disent la même chose (SPEC.md, « Conditions de test », Réglages figés).
 */
import { describe, expect, it } from 'vitest';
import { SEUILS_METEO_TEST } from '../../tests/fixtures/reglages.js';
import { SEUILS_METEO } from './settings.js';

describe('seuils météo', () => {
  it('le jeu fixe des tests est identique à settings.ts', () => {
    expect(SEUILS_METEO_TEST).toEqual(SEUILS_METEO);
  });
});
