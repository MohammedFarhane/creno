/**
 * Tests de lister_lieux sur la base de test : les 7 lieux de la migration, pour le responsable seulement.
 * SPEC.md, « Lieux de démonstration » et « Outils et périmètre de chaque outil ». Aucun appel au modèle.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listerLieuxResultatSchema } from '@creno/shared';
import { JEUX_METEO, sourceMeteoSimulee } from '../../tests/fixtures/meteo.js';
import { identite, lignesDuJournal, ouvrirDependances, preparerDonnees, type DonneesDeTest } from '../../tests/donnees-de-test.js';
import { listerLieux } from './lister-lieux.js';

let donnees: DonneesDeTest;
const fermetures: (() => Promise<void>)[] = [];

beforeEach(async () => {
  donnees = await preparerDonnees();
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
});

/** Appelle l'outil avec cette identité, comme le jeton signé la donnerait. */
async function appeler(membreId: number, profil: 'membre' | 'responsable') {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
  fermetures.push(fermer);
  return listerLieux(identite(membreId, profil), dependances);
}

describe('le responsable voit les lieux', () => {
  it('les 7 lieux, par site puis par espace, avec intérieur ou extérieur déduit de l’espace', async () => {
    const reponse = await appeler(donnees.membres.chef, 'responsable');
    expect(reponse.isError).toBeFalsy();
    const { lieux } = listerLieuxResultatSchema.parse(reponse.structuredContent);
    expect(lieux.map(({ site, espace, exterieur }) => ({ site, espace, exterieur }))).toEqual([
      { site: 'Les Grands Malades', espace: 'falaise', exterieur: true },
      { site: 'Liège', espace: 'mur_exterieur', exterieur: true },
      { site: 'Liège', espace: 'salle', exterieur: false },
      { site: 'Namur', espace: 'mur_exterieur', exterieur: true },
      { site: 'Namur', espace: 'salle', exterieur: false },
      { site: 'Rochers de Beez', espace: 'falaise', exterieur: true },
      { site: 'Rochers de Freÿr', espace: 'falaise', exterieur: true },
    ]);
    expect(new Set(lieux.map((lieu) => lieu.id)).size).toBe(7);
  });
});

describe('refusé à tout autre', () => {
  it('un membre : refusé, au journal', async () => {
    const reponse = await appeler(donnees.membres.lea, 'membre');
    expect(reponse.isError).toBe(true);
    expect(reponse.structuredContent).toBeUndefined();
    expect(await lignesDuJournal('refus_garde_fou')).toContainEqual({ garde: 'profil', outil: 'lister_lieux', profil: 'membre' });
  });

  it('un jeton « responsable » pour un compte qui est membre en base : refusé', async () => {
    const reponse = await appeler(donnees.membres.lea, 'responsable');
    expect(reponse.isError).toBe(true);
    expect(await lignesDuJournal('refus_garde_fou')).toContainEqual({ garde: 'membre_inconnu', outil: 'lister_lieux' });
  });
});
