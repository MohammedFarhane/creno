/**
 * Tests de liste_inscrits sur la base de test : les réservations actives d'un créneau, pour le responsable
 * seulement. SPEC.md, « Le responsable et ses créneaux » et « Interdits », n° 2. Aucun appel au modèle.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listeInscritsResultatSchema } from '@creno/shared';
import { ouvrirPool } from '../../tests/base-de-test.js';
import { JEUX_METEO, sourceMeteoSimulee } from '../../tests/fixtures/meteo.js';
import {
  ajouterReservationDeTest,
  identite,
  lignesDuJournal,
  ouvrirDependances,
  preparerDonnees,
  type DonneesDeTest,
} from '../../tests/donnees-de-test.js';
import { listeInscrits } from './liste-inscrits.js';

let donnees: DonneesDeTest;
const fermetures: (() => Promise<void>)[] = [];

beforeEach(async () => {
  donnees = await preparerDonnees();
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
});

async function appeler(membreId: number, profil: 'membre' | 'responsable', creneauId: number) {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
  fermetures.push(fermer);
  return listeInscrits({ creneauId }, identite(membreId, profil), dependances);
}

describe('le responsable voit les inscrits d’un créneau', () => {
  it('les réservations actives seulement, par ordre alphabétique ; le responsable inscrit n’a pas de niveau', async () => {
    const creneau = donnees.creneaux.salleDemain;
    await ajouterReservationDeTest(donnees.membres.zoe, creneau);
    await ajouterReservationDeTest(donnees.membres.lea, creneau);
    await ajouterReservationDeTest(donnees.membres.chef, creneau);
    const deTom = await ajouterReservationDeTest(donnees.membres.tom, creneau);
    const admin = ouvrirPool('admin');
    await admin.query("UPDATE reservations SET statut = 'annulee' WHERE id = $1", [deTom]);
    await admin.end();

    const reponse = await appeler(donnees.membres.chef, 'responsable', creneau);
    expect(reponse.isError).toBeFalsy();
    const resultat = listeInscritsResultatSchema.parse(reponse.structuredContent);
    expect(resultat.creneau).toEqual({
      id: creneau,
      titre: 'Grimpe libre du dimanche',
      debut: '2026-12-13T10:00:00+01:00',
      fin: '2026-12-13T12:00:00+01:00',
      statut: 'ouvert',
    });
    expect(resultat.inscrits).toEqual([
      { id: donnees.membres.lea, nom: 'Léa Martin', niveau: 'intermediaire' },
      { id: donnees.membres.chef, nom: 'Responsable', niveau: null },
      { id: donnees.membres.zoe, nom: 'Zoé Lambert', niveau: 'professionnel' },
    ]);
    expect(JSON.stringify(reponse)).not.toContain('@');
  });

  it('créneau sans inscrit : liste vide ; créneau inconnu : refusé', async () => {
    const vide = await appeler(donnees.membres.chef, 'responsable', donnees.creneaux.pro);
    expect(listeInscritsResultatSchema.parse(vide.structuredContent).inscrits).toEqual([]);

    const inconnu = await appeler(donnees.membres.chef, 'responsable', 999_999);
    expect(inconnu.isError).toBe(true);
    expect(inconnu.content).toEqual([{ type: 'text', text: 'Ce créneau n’existe pas.' }]);
  });
});

describe('refusé à tout autre', () => {
  it('un membre demande les inscrits du cours complet : refusé, aucun nom transmis, au journal', async () => {
    const reponse = await appeler(donnees.membres.lea, 'membre', donnees.creneaux.complet);
    expect(reponse.isError).toBe(true);
    expect(JSON.stringify(reponse)).not.toContain('Zoé');
    expect(await lignesDuJournal('refus_garde_fou')).toContainEqual({ garde: 'profil', outil: 'liste_inscrits', profil: 'membre' });
  });

  it('un jeton « responsable » pour un compte qui est membre en base : refusé, aucun nom transmis', async () => {
    const reponse = await appeler(donnees.membres.lea, 'responsable', donnees.creneaux.complet);
    expect(reponse.isError).toBe(true);
    expect(JSON.stringify(reponse)).not.toContain('Zoé');
  });
});
