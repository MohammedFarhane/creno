/** Tests du fuseau horaire de Bruxelles, y compris les deux changements d'heure de l'année. */
import { describe, expect, it } from 'vitest';
import {
  ajouterJours,
  debutDuJourBruxelles,
  decalageBruxelles,
  decrireHoraire,
  instantBruxelles,
  heureBruxelles,
  jourBruxelles,
  jourDeLaSemaine,
  joursEntre,
  versIsoBruxelles,
} from './fuseau.js';

describe('decalageBruxelles', () => {
  it('vaut +01:00 en hiver et +02:00 en été', () => {
    expect(decalageBruxelles(new Date('2026-12-13T09:00:00Z'))).toBe('+01:00');
    expect(decalageBruxelles(new Date('2026-07-13T09:00:00Z'))).toBe('+02:00');
  });
});

describe('versIsoBruxelles', () => {
  it('écrit l’heure locale avec son décalage', () => {
    expect(versIsoBruxelles(new Date('2026-12-13T09:00:00Z'))).toBe('2026-12-13T10:00:00+01:00');
    expect(versIsoBruxelles(new Date('2026-07-13T08:00:00Z'))).toBe('2026-07-13T10:00:00+02:00');
  });

  it('change de jour quand minuit est passé à Bruxelles, pas en temps universel', () => {
    expect(versIsoBruxelles(new Date('2026-12-12T23:30:00Z'))).toBe('2026-12-13T00:30:00+01:00');
  });
});

describe('heureBruxelles', () => {
  it('donne l’heure locale, en hiver comme en été', () => {
    expect(heureBruxelles(new Date('2026-12-12T17:00:00Z'))).toBe('18:00');
    expect(heureBruxelles(new Date('2027-06-12T17:05:00Z'))).toBe('19:05');
  });

  it('redonne, avec le jour, l’instant de départ', () => {
    const instant = instantBruxelles('2027-03-28', '10:00');
    expect(instantBruxelles(jourBruxelles(instant), heureBruxelles(instant))).toEqual(instant);
  });
});

describe('jourBruxelles', () => {
  it('donne le jour local', () => {
    expect(jourBruxelles(new Date('2026-12-12T23:30:00Z'))).toBe('2026-12-13');
    expect(jourBruxelles(new Date('2026-12-12T22:59:59Z'))).toBe('2026-12-12');
  });
});

describe('debutDuJourBruxelles', () => {
  it('donne minuit, heure de Bruxelles', () => {
    expect(debutDuJourBruxelles('2026-12-13').toISOString()).toBe('2026-12-12T23:00:00.000Z');
    expect(debutDuJourBruxelles('2026-07-13').toISOString()).toBe('2026-07-12T22:00:00.000Z');
  });

  it('reste juste les jours de changement d’heure', () => {
    // Passage à l'heure d'été le 28 mars 2027, à 2 h : minuit est encore en heure d'hiver.
    expect(debutDuJourBruxelles('2027-03-28').toISOString()).toBe('2027-03-27T23:00:00.000Z');
    expect(debutDuJourBruxelles('2027-03-29').toISOString()).toBe('2027-03-28T22:00:00.000Z');
    // Retour à l'heure d'hiver le 31 octobre 2027, à 3 h : minuit est encore en heure d'été.
    expect(debutDuJourBruxelles('2027-10-31').toISOString()).toBe('2027-10-30T22:00:00.000Z');
    expect(debutDuJourBruxelles('2027-11-01').toISOString()).toBe('2027-10-31T23:00:00.000Z');
  });
});

describe('ajouterJours et joursEntre', () => {
  it('comptent en jours du calendrier, changement de mois et d’année compris', () => {
    expect(ajouterJours('2026-12-29', 7)).toBe('2027-01-05');
    expect(joursEntre('2026-12-01', '2026-12-31')).toBe(30);
    expect(joursEntre('2027-03-27', '2027-03-29')).toBe(2);
  });
});

describe('decrireHoraire', () => {
  it('décrit l’horaire en français, heure de Bruxelles', () => {
    expect(decrireHoraire(new Date('2026-12-13T09:00:00Z'), new Date('2026-12-13T11:00:00Z'))).toBe(
      'dimanche 13 décembre 2026, de 10:00 à 12:00',
    );
  });
});

describe('instantBruxelles', () => {
  it('heure d’hiver, puis heure d’été, autour des deux changements d’heure', () => {
    expect(instantBruxelles('2026-12-15', '18:00').toISOString()).toBe('2026-12-15T17:00:00.000Z');
    expect(instantBruxelles('2027-03-27', '10:00').toISOString()).toBe('2027-03-27T09:00:00.000Z');
    expect(instantBruxelles('2027-03-28', '10:00').toISOString()).toBe('2027-03-28T08:00:00.000Z');
    expect(instantBruxelles('2027-10-30', '10:00').toISOString()).toBe('2027-10-30T08:00:00.000Z');
    expect(instantBruxelles('2027-10-31', '10:00').toISOString()).toBe('2027-10-31T09:00:00.000Z');
  });

  it('minuit donne le même instant que debutDuJourBruxelles', () => {
    expect(instantBruxelles('2027-03-28', '00:00')).toEqual(debutDuJourBruxelles('2027-03-28'));
  });
});

describe('jourDeLaSemaine', () => {
  it('0 pour dimanche, 6 pour samedi', () => {
    expect(jourDeLaSemaine('2026-12-13')).toBe(0);
    expect(jourDeLaSemaine('2026-12-15')).toBe(2);
    expect(jourDeLaSemaine('2026-12-12')).toBe(6);
  });
});
