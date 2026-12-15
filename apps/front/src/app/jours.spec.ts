/**
 * Tests des jours du calendrier : aujourd'hui est celui de Bruxelles, l'ajout de jours passe les mois,
 * les années et les changements d'heure sans se tromper, et chaque jour retrouve le lundi de sa semaine.
 */
import { ajouterJours, aujourdhui, lundiDeLaSemaine } from './jours';

describe('Jours du calendrier', () => {
  afterEach(() => vi.useRealTimers());

  it('aujourd’hui est le jour de Bruxelles, même quand il est déjà demain ailleurs', () => {
    vi.setSystemTime(new Date('2026-12-14T22:30:00Z')); // 23:30 à Bruxelles, le 15 en Asie
    expect(aujourdhui()).toBe('2026-12-14');
    vi.setSystemTime(new Date('2026-12-14T23:30:00Z')); // 00:30 le 15 à Bruxelles
    expect(aujourdhui()).toBe('2026-12-15');
  });

  it('ajouter des jours passe les mois, les années et le changement d’heure', () => {
    expect(ajouterJours('2026-12-14', 6)).toBe('2026-12-20');
    expect(ajouterJours('2026-12-28', 7)).toBe('2027-01-04');
    expect(ajouterJours('2027-03-27', 1)).toBe('2027-03-28'); // nuit du passage à l'heure d'été
    expect(ajouterJours('2027-03-28', 1)).toBe('2027-03-29');
    expect(ajouterJours('2026-12-21', -7)).toBe('2026-12-14');
  });

  it('le lundi de la semaine : lui-même un lundi, six jours plus tôt un dimanche, même d’une année à l’autre', () => {
    expect(lundiDeLaSemaine('2026-12-14')).toBe('2026-12-14'); // lundi
    expect(lundiDeLaSemaine('2026-12-16')).toBe('2026-12-14'); // mercredi
    expect(lundiDeLaSemaine('2026-12-20')).toBe('2026-12-14'); // dimanche
    expect(lundiDeLaSemaine('2027-01-03')).toBe('2026-12-28'); // dimanche, la semaine a commencé l'année d'avant
  });
});
