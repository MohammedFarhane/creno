/**
 * Les seuils météo et l'horizon des prévisions existent en deux endroits : settings.ts (le code) et le jeu fixe
 * des tests. Ces tests vérifient qu'ils disent la même chose (SPEC.md, « Conditions de test », Réglages figés).
 */
import { describe, expect, it } from 'vitest';
import { HORIZON_TEST_JOURS, SEUILS_METEO_TEST } from '../../tests/fixtures/reglages.js';
import { HORIZON_PREVISION_JOURS, SEUILS_METEO } from './settings.js';

describe('seuils météo', () => {
  it('le jeu fixe des tests est identique à settings.ts', () => {
    expect(SEUILS_METEO_TEST).toEqual(SEUILS_METEO);
  });

  it('l’horizon des prévisions du jeu fixe est celui de settings.ts', () => {
    expect(HORIZON_TEST_JOURS).toBe(HORIZON_PREVISION_JOURS);
  });
});
