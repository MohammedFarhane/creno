/**
 * Tests de la mémoire courte de la météo, avec l'horloge figée.
 * La durée de 30 minutes est celle de la SPEC (« Gestion des erreurs et limites d'exécution »).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { avancerHorloge, figerHorloge, retablirHorloge } from '@creno/server-kit';
import { JEUX_METEO, serieHoraire } from '../../tests/fixtures/meteo.js';
import { creerMemoireMeteo } from './memoire.js';
import type { ResultatPrevisions } from './open-meteo.js';

const LIEGE = { latitude: 50.63972, longitude: 5.57056 };
const NAMUR = { latitude: 50.467, longitude: 4.867 };
const MINUTE = 60_000;
const REUSSITE: ResultatPrevisions = {
  ok: true,
  heures: serieHoraire('2026-12-12T00:00:00Z', '2026-12-12T03:00:00Z', JEUX_METEO.beauTemps),
};
const ECHEC: ResultatPrevisions = { ok: false, raison: 'panne simulée' };

/** Faux chargeur qui rend les résultats dans l'ordre et compte ses appels. */
function chargeur(resultats: ResultatPrevisions[]) {
  const appels: string[] = [];
  const charger = async (coordonnees: { latitude: number; longitude: number }) => {
    appels.push(`${coordonnees.latitude},${coordonnees.longitude}`);
    return resultats.shift() ?? REUSSITE;
  };
  return { charger, appels };
}

afterEach(() => {
  retablirHorloge();
});

describe('creerMemoireMeteo', () => {
  it('garde une prévision 30 minutes, puis la recharge', async () => {
    figerHorloge('2026-12-12T09:00:00+01:00');
    const { charger, appels } = chargeur([]);
    const source = creerMemoireMeteo(charger, 30);

    await source.previsions(LIEGE);
    avancerHorloge(29 * MINUTE);
    expect((await source.previsions(LIEGE)).ok).toBe(true);
    expect(appels).toHaveLength(1);

    avancerHorloge(1 * MINUTE);
    await source.previsions(LIEGE);
    expect(appels).toHaveLength(2);
  });

  it('partage la prévision entre deux espaces d’un même site (mêmes coordonnées)', async () => {
    figerHorloge('2026-12-12T09:00:00+01:00');
    const { charger, appels } = chargeur([]);
    const source = creerMemoireMeteo(charger, 30);

    await source.previsions({ latitude: 50.63972, longitude: 5.57056 }); // Liège, salle
    await source.previsions({ latitude: 50.63972, longitude: 5.57056 }); // Liège, mur extérieur
    expect(appels).toHaveLength(1);
  });

  it('garde une prévision par coordonnées', async () => {
    figerHorloge('2026-12-12T09:00:00+01:00');
    const { charger, appels } = chargeur([]);
    const source = creerMemoireMeteo(charger, 30);

    await source.previsions(LIEGE);
    await source.previsions(NAMUR);
    expect(appels).toEqual(['50.63972,5.57056', '50.467,4.867']);
  });

  it('ne garde pas un échec : la demande suivante rappelle Open-Meteo', async () => {
    figerHorloge('2026-12-12T09:00:00+01:00');
    const { charger, appels } = chargeur([ECHEC, REUSSITE]);
    const source = creerMemoireMeteo(charger, 30);

    expect((await source.previsions(LIEGE)).ok).toBe(false);
    expect((await source.previsions(LIEGE)).ok).toBe(true);
    expect((await source.previsions(LIEGE)).ok).toBe(true);
    expect(appels).toHaveLength(2);
  });
});
