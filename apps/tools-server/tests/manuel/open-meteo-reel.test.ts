/**
 * Vérification de l'appel réel à Open-Meteo (SPEC.md, « Conditions de test » : l'appel réel est vérifié à part).
 * Ce test sort sur Internet : il ne fait pas partie de `npm test`. Commande : npm run test:meteo-reelle.
 */
import { describe, expect, it } from 'vitest';
import { maintenant } from '@creno/server-kit';
import { HORIZON_PREVISION_JOURS, JOURS_DE_PREVISION, OPEN_METEO, SEUILS_METEO } from '../../src/config/settings.js';
import { jugerMeteo } from '../../src/rules/meteo.js';
import { chargerPrevisions } from '../../src/weather/open-meteo.js';

const FREYR = { latitude: 50.22541, longitude: 4.89402 };
const HEURE = 3_600_000;

describe('Open-Meteo, appel réel', () => {
  it('rend des prévisions heure par heure, de la veille à l’horizon, et un verdict connu', async () => {
    const resultat = await chargerPrevisions(FREYR, { ...OPEN_METEO, joursDePrevision: JOURS_DE_PREVISION });
    if (!resultat.ok) {
      throw new Error(resultat.raison);
    }
    // La veille, plus JOURS_DE_PREVISION jours, à 24 heures par jour.
    expect(resultat.heures).toHaveLength((1 + JOURS_DE_PREVISION) * 24);
    resultat.heures.forEach((heure, i) => {
      if (i > 0) {
        expect(heure.instant.getTime() - (resultat.heures[i - 1]?.instant.getTime() ?? 0)).toBe(HEURE);
      }
    });

    // Une séance demain, de 10 h à 12 h en temps universel.
    const demain = new Date(Math.floor(maintenant().getTime() / (24 * HEURE)) * 24 * HEURE + 34 * HEURE);
    const seance = { debut: demain, fin: new Date(demain.getTime() + 2 * HEURE) };
    const meteo = jugerMeteo(seance, resultat.heures, maintenant(), SEUILS_METEO, HORIZON_PREVISION_JOURS);
    expect(['bonne', 'mauvaise']).toContain(meteo.verdict);
    console.log(`Rochers de Freÿr, ${seance.debut.toISOString()} : ${meteo.verdict}`, meteo.previsions);
  });
});
