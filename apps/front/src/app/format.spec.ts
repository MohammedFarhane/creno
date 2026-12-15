/** Tests de la mise en forme : heures de Bruxelles en hiver comme en été, séance sur deux jours, nombres à la française. */
import { formaterDollars, formaterHeure, formaterJour, formaterNombre, formaterPlage } from './format';

describe('Mise en forme', () => {
  it('les heures sont celles de Bruxelles, en hiver (UTC+1) comme en été (UTC+2)', () => {
    expect(formaterHeure('2026-12-12T09:00:00Z')).toBe('10:00');
    expect(formaterHeure('2026-07-12T09:00:00Z')).toBe('11:00');
  });

  it('un jour du calendrier : son nom, le jour et le mois', () => {
    expect(formaterJour('2026-12-14')).toBe('lundi 14 décembre');
    expect(formaterJour('2027-07-01')).toBe('jeudi 1 juillet');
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

  it('les milliers sont séparés par une espace fine insécable (\u202f), comme l’écrit le français de Belgique', () => {
    expect(formaterNombre(156227)).toBe('156\u202f227');
  });

  it('les dollars ont de deux à quatre décimales', () => {
    expect(formaterDollars(2)).toBe('2,00 $');
    expect(formaterDollars(0.036231)).toBe('0,0362 $');
  });
});
