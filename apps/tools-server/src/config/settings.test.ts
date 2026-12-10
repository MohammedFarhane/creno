/**
 * Les seuils météo existent en trois endroits : settings.ts (le code), le jeu fixe des tests et
 * les consignes CS-5 du club (le document indexé). Ce test vérifie qu'ils disent la même chose
 * (SPEC.md, « Conditions de test », Réglages figés, et « Risques résiduels »).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEUILS_METEO_TEST } from '../../tests/fixtures/reglages.js';
import { SEUILS_METEO } from './settings.js';

const CONSIGNES = readFileSync(new URL('../../../../documents-club/consignes-securite.md', import.meta.url), 'utf8');

/** Texte de la section CS-5, jusqu'au titre suivant. */
function sectionCs5(): string {
  const debut = CONSIGNES.indexOf('## CS-5');
  expect(debut, 'section CS-5 introuvable').toBeGreaterThanOrEqual(0);
  const suite = CONSIGNES.indexOf('\n## ', debut + 1);
  return CONSIGNES.slice(debut, suite === -1 ? undefined : suite);
}

/** Nombres de la colonne « Limite » de la ligne du tableau qui commence par `condition`. */
function limites(condition: string): number[] {
  const ligne = sectionCs5()
    .split('\n')
    .find((texte) => texte.startsWith(`| ${condition}`));
  expect(ligne, `ligne « ${condition} » introuvable dans CS-5`).toBeDefined();
  const limite = ligne?.split('|')[2] ?? '';
  return [...limite.matchAll(/\d+(?:,\d+)?/g)].map((nombre) => Number(nombre[0].replace(',', '.')));
}

describe('seuils météo', () => {
  it('le jeu fixe des tests est identique à settings.ts', () => {
    expect(SEUILS_METEO_TEST).toEqual(SEUILS_METEO);
  });

  it('settings.ts dit la même chose que les consignes CS-5 du club', () => {
    expect(limites('Pluie pendant la séance')).toEqual([SEUILS_METEO.pluieSeanceMaxMmParHeure]);
    expect(limites('Pluie sur les 24 heures')).toEqual([SEUILS_METEO.pluie24hMaxMm]);
    expect(limites('Température')).toEqual([SEUILS_METEO.temperatureMinC, SEUILS_METEO.temperatureMaxC]);
    expect(limites('Humidité')).toEqual([SEUILS_METEO.humiditeMaxPourcent]);
    expect(limites('Vent')).toEqual([SEUILS_METEO.ventMaxKmh]);
  });
});
