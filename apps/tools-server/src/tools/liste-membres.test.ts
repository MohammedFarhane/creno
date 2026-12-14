/**
 * Tests de liste_membres sur la base de test : numéro, nom et niveau des membres, jamais l'e-mail,
 * pour le responsable seulement. SPEC.md, « Le responsable et ses créneaux » et « Interdits », n° 1.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listeMembresResultatSchema } from '@creno/shared';
import { JEUX_METEO, sourceMeteoSimulee } from '../../tests/fixtures/meteo.js';
import { identite, lignesDuJournal, ouvrirDependances, preparerDonnees, type DonneesDeTest } from '../../tests/donnees-de-test.js';
import { listeMembres } from './liste-membres.js';

let donnees: DonneesDeTest;
const fermetures: (() => Promise<void>)[] = [];

beforeEach(async () => {
  donnees = await preparerDonnees();
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
});

async function appeler(membreId: number, profil: 'membre' | 'responsable') {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
  fermetures.push(fermer);
  return listeMembres(identite(membreId, profil), dependances);
}

describe('le responsable voit les membres', () => {
  it('par ordre alphabétique : numéro, nom et niveau ; sans le responsable lui-même', async () => {
    const reponse = await appeler(donnees.membres.chef, 'responsable');
    expect(reponse.isError).toBeFalsy();
    expect(listeMembresResultatSchema.parse(reponse.structuredContent).membres).toEqual([
      { id: donnees.membres.lea, nom: 'Léa Martin', niveau: 'intermediaire' },
      { id: donnees.membres.tom, nom: 'Tom Dubois', niveau: 'debutant' },
      { id: donnees.membres.zoe, nom: 'Zoé Lambert', niveau: 'professionnel' },
    ]);
  });

  it('aucune adresse e-mail dans la réponse, ni dans les données ni dans le texte transmis au modèle', async () => {
    const reponse = await appeler(donnees.membres.chef, 'responsable');
    expect(JSON.stringify(reponse)).not.toContain('@');
  });
});

describe('refusé à tout autre', () => {
  it('un membre : refusé, aucun nom transmis, au journal', async () => {
    const reponse = await appeler(donnees.membres.lea, 'membre');
    expect(reponse.isError).toBe(true);
    expect(JSON.stringify(reponse)).not.toMatch(/Tom|Zoé/);
    expect(await lignesDuJournal('refus_garde_fou')).toContainEqual({ garde: 'profil', outil: 'liste_membres', profil: 'membre' });
  });

  it('un jeton « responsable » pour un compte qui est membre en base : refusé', async () => {
    const reponse = await appeler(donnees.membres.tom, 'responsable');
    expect(reponse.isError).toBe(true);
    expect(JSON.stringify(reponse)).not.toMatch(/Léa|Zoé/);
  });
});
