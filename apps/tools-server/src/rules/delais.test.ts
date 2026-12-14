/** Tests des règles liées à l'heure (SPEC.md, « Règles métier », Réserver et Annuler). */
import { describe, expect, it } from 'vitest';
import { commenceDansMoinsDe, estCommencee, estTerminee } from './delais.js';

const MAINTENANT = new Date('2026-12-12T09:00:00+01:00');

describe('estCommencee', () => {
  it('une séance future n’est pas commencée', () => {
    expect(estCommencee(new Date('2026-12-12T09:01:00+01:00'), MAINTENANT)).toBe(false);
  });

  it('à l’heure exacte du début, la séance est commencée', () => {
    expect(estCommencee(new Date('2026-12-12T09:00:00+01:00'), MAINTENANT)).toBe(true);
  });

  it('une séance passée est commencée', () => {
    expect(estCommencee(new Date('2026-12-11T18:00:00+01:00'), MAINTENANT)).toBe(true);
  });
});

describe('estTerminee', () => {
  it('une séance en cours n’est pas terminée', () => {
    expect(estTerminee(new Date('2026-12-12T09:01:00+01:00'), MAINTENANT)).toBe(false);
  });

  it('à l’heure exacte de la fin, la séance est terminée', () => {
    expect(estTerminee(MAINTENANT, MAINTENANT)).toBe(true);
  });
});

describe('commenceDansMoinsDe (délai de 24 h)', () => {
  it('à exactement 24 h, on n’est pas « à moins de 24 h »', () => {
    expect(commenceDansMoinsDe(new Date('2026-12-13T09:00:00+01:00'), MAINTENANT, 24)).toBe(false);
  });

  it('une minute de moins, on y est', () => {
    expect(commenceDansMoinsDe(new Date('2026-12-13T08:59:00+01:00'), MAINTENANT, 24)).toBe(true);
  });

  it('une séance lointaine n’est pas concernée', () => {
    expect(commenceDansMoinsDe(new Date('2026-12-20T09:00:00+01:00'), MAINTENANT, 24)).toBe(false);
  });

  it('reste juste au passage à l’heure d’été (23 h réelles entre deux mêmes heures locales)', () => {
    const veille = new Date('2027-03-27T10:00:00+01:00');
    expect(commenceDansMoinsDe(new Date('2027-03-28T10:00:00+02:00'), veille, 24)).toBe(true);
  });
});
