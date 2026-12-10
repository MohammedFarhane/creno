/**
 * Jeu de réglages fixe des tests (SPEC.md, « Conditions de test », Réglages figés).
 * Les tests des règles reçoivent ces valeurs, pas celles de settings.ts : un changement de réglage ne
 * modifie donc pas les tests en silence. Un test compare ce jeu à settings.ts et aux consignes CS-5.
 */
import type { SeuilsMeteo } from '../../src/config/settings.js';

export const SEUILS_METEO_TEST: SeuilsMeteo = {
  pluieSeanceMaxMmParHeure: 0.1,
  pluie24hMaxMm: 1,
  temperatureMinC: 5,
  temperatureMaxC: 28,
  humiditeMaxPourcent: 80,
  ventMaxKmh: 30,
};

export const HORIZON_TEST_JOURS = 7;
