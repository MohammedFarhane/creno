/**
 * Tests de l'horloge : on peut la figer, l'avancer et la rendre au système.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { avancerHorloge, figerHorloge, maintenant, retablirHorloge } from './horloge.js';

afterEach(() => {
  retablirHorloge();
});

describe('horloge', () => {
  it('suit le système quand elle n’est pas figée', () => {
    const avant = Date.now();
    const instant = maintenant().getTime();
    expect(instant).toBeGreaterThanOrEqual(avant);
    expect(instant).toBeLessThanOrEqual(Date.now());
  });

  it('renvoie l’instant figé, même après un délai réel', async () => {
    figerHorloge('2026-12-12T10:00:00+01:00');
    await new Promise((resoudre) => setTimeout(resoudre, 20));
    expect(maintenant().toISOString()).toBe('2026-12-12T09:00:00.000Z');
  });

  it('avance de la durée demandée', () => {
    figerHorloge('2026-12-12T10:00:00+01:00');
    avancerHorloge(24 * 60 * 60 * 1000);
    expect(maintenant().toISOString()).toBe('2026-12-13T09:00:00.000Z');
  });

  it('renvoie une copie : modifier la date reçue ne change pas l’horloge', () => {
    figerHorloge('2026-12-12T10:00:00+01:00');
    maintenant().setFullYear(2000);
    expect(maintenant().getUTCFullYear()).toBe(2026);
  });

  it('refuse un instant invalide', () => {
    expect(() => figerHorloge('pas une date')).toThrow('Instant invalide');
  });

  it('refuse d’avancer une horloge non figée, ou de reculer', () => {
    expect(() => avancerHorloge(1000)).toThrow('doit être figée');
    figerHorloge('2026-12-12T10:00:00+01:00');
    expect(() => avancerHorloge(-1)).toThrow('ne recule pas');
  });

  it('revient au système après rétablissement', () => {
    figerHorloge('2000-01-01T00:00:00Z');
    retablirHorloge();
    expect(maintenant().getUTCFullYear()).toBeGreaterThanOrEqual(2026);
  });
});
