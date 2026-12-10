/** Tests de la mise en forme : heures de Bruxelles en hiver comme en été, séance sur deux jours, nombres à la française. */
import { formaterHeure, formaterNombre, formaterPlage } from './format';

describe('Mise en forme', () => {
  it('les heures sont celles de Bruxelles, en hiver (UTC+1) comme en été (UTC+2)', () => {
    expect(formaterHeure('2026-12-12T09:00:00Z')).toBe('10:00');
    expect(formaterHeure('2026-07-12T09:00:00Z')).toBe('11:00');
  });

  it('une séance d’un seul jour : le jour puis les deux heures', () => {
    expect(formaterPlage('2026-12-12T10:00:00+01:00', '2026-12-12T16:00:00+01:00')).toBe('samedi 12 décembre, 10:00 – 16:00');
  });

  it('une séance qui finit le lendemain : les deux jours', () => {
    expect(formaterPlage('2026-12-12T22:00:00+01:00', '2026-12-13T01:00:00+01:00')).toBe(
      'samedi 12 décembre, 22:00 – dimanche 13 décembre, 01:00',
    );
  });

  it('les nombres ont une virgule et une décimale au plus', () => {
    expect(formaterNombre(1.25)).toBe('1,3');
    expect(formaterNombre(0)).toBe('0');
  });
});
