/**
 * Tests de lister_creneaux sur la base de test, horloge figée, météo simulée. Aucun appel au modèle.
 * SPEC.md, « Outils », « Le responsable et ses créneaux » et « Météo dans le chat ».
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import { listerCreneauxResultatSchema, type ListerCreneauxResultat } from '@creno/shared';
import { JEUX_METEO, sourceMeteoSimulee } from '../../tests/fixtures/meteo.js';
import {
  identite,
  lignesDuJournal,
  MAINTENANT_TEST,
  ouvrirDependances,
  preparerDonnees,
  type DonneesDeTest,
} from '../../tests/donnees-de-test.js';
import { listerCreneaux } from './lister-creneaux.js';

let donnees: DonneesDeTest;
const fermetures: (() => Promise<void>)[] = [];

beforeAll(async () => {
  donnees = await preparerDonnees();
  figerHorloge(MAINTENANT_TEST);
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
});

afterAll(() => {
  retablirHorloge();
});

/** Appelle l'outil et vérifie que sa réponse respecte le format partagé. */
async function lister(
  parametres: { du?: string; au?: string },
  qui: 'lea' | 'chef' = 'lea',
  meteo: Parameters<typeof ouvrirDependances>[0] = sourceMeteoSimulee(JEUX_METEO.beauTemps),
): Promise<ListerCreneauxResultat> {
  const { dependances, fermer } = ouvrirDependances(meteo);
  fermetures.push(fermer);
  const profil = qui === 'chef' ? 'responsable' : 'membre';
  const reponse = await listerCreneaux(parametres, identite(donnees.membres[qui], profil), dependances);
  expect(reponse.isError).toBeFalsy();
  return listerCreneauxResultatSchema.parse(reponse.structuredContent);
}

function parTitre(resultat: ListerCreneauxResultat, titre: string) {
  const creneau = resultat.creneaux.find((c) => c.titre === titre);
  expect(creneau, `créneau « ${titre} » absent`).toBeDefined();
  return creneau!;
}

describe('lister_creneaux pour un membre', () => {
  it('sans période : les créneaux ouverts des 7 prochains jours, pas encore commencés, dans l’ordre', async () => {
    const resultat = await lister({});
    expect(resultat.debut).toBe('2026-12-12T09:00:00+01:00');
    expect(resultat.fin).toBe('2026-12-19T09:00:00+01:00');
    expect(resultat.creneaux.map((c) => c.titre)).toEqual([
      'Mur du samedi soir',
      'Grimpe libre du dimanche',
      'Cours technique',
      'Séance de midi',
      'Sortie à Freÿr',
      'Cours complet',
      'Cours expert',
      'Dernière place',
    ]);
  });

  it('ne montre pas au membre les créneaux annulés', async () => {
    const resultat = await lister({});
    expect(resultat.creneaux.every((c) => c.statut === 'ouvert')).toBe(true);
  });

  it('donne les heures de Bruxelles, et les places restantes calculées par le code', async () => {
    const resultat = await lister({});
    expect(parTitre(resultat, 'Grimpe libre du dimanche')).toMatchObject({
      debut: '2026-12-13T10:00:00+01:00',
      fin: '2026-12-13T12:00:00+01:00',
      site: 'Liège',
      espace: 'salle',
      exterieur: false,
      placesRestantes: 8,
    });
    expect(parTitre(resultat, 'Cours complet').placesRestantes).toBe(0);
  });

  it('donne la météo des séances en extérieur, et rien pour la salle', async () => {
    const resultat = await lister({});
    expect(parTitre(resultat, 'Grimpe libre du dimanche').meteo).toBeNull();
    expect(parTitre(resultat, 'Sortie à Freÿr').meteo).toMatchObject({ verdict: 'bonne', critereEnCause: null });
    expect(parTitre(resultat, 'Mur du samedi soir').meteo).toMatchObject({ verdict: 'bonne' });
  });

  it('rend le verdict de la météo simulée « pluie »', async () => {
    const resultat = await lister({}, 'lea', sourceMeteoSimulee(JEUX_METEO.pluie));
    expect(parTitre(resultat, 'Sortie à Freÿr').meteo).toMatchObject({ verdict: 'mauvaise', critereEnCause: 'pluie_seance' });
  });

  it('Open-Meteo en panne : météo inconnue, et une ligne d’erreur au journal', async () => {
    const resultat = await lister({}, 'lea', sourceMeteoSimulee('panne'));
    expect(parTitre(resultat, 'Sortie à Freÿr').meteo).toEqual({ verdict: 'inconnue', critereEnCause: null, previsions: null });
    const erreurs = await lignesDuJournal('erreur');
    expect(erreurs.at(-1)).toMatchObject({ source: 'open-meteo', raison: 'panne simulée' });
  });

  it('séance au-delà de 7 jours : trop lointaine, sans appel à Open-Meteo', async () => {
    const meteo = sourceMeteoSimulee(JEUX_METEO.beauTemps);
    const resultat = await lister({ du: '2026-12-20', au: '2026-12-31' }, 'lea', meteo);
    expect(resultat.creneaux.map((c) => c.titre)).toEqual(['Sortie à Beez']);
    expect(resultat.creneaux[0]?.meteo?.verdict).toBe('trop_lointaine');
    expect(meteo.appels).toBe(0);
  });

  it('une seule demande météo par lieu, même pour plusieurs séances', async () => {
    const meteo = sourceMeteoSimulee(JEUX_METEO.beauTemps);
    await lister({}, 'lea', meteo);
    // Deux lieux en extérieur dans la semaine : Liège (mur) et les Rochers de Freÿr.
    expect(meteo.appels).toBe(2);
  });
});

describe('lister_creneaux pour le responsable', () => {
  it('montre aussi les créneaux annulés, avec leur statut', async () => {
    const resultat = await lister({}, 'chef');
    expect(parTitre(resultat, 'Cours annulé').statut).toBe('annule');
    expect(resultat.creneaux).toHaveLength(9);
  });
});

describe('période refusée', () => {
  it('refuse plus de 31 jours, avec une explication écrite par le code', async () => {
    const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
    fermetures.push(fermer);
    const reponse = await listerCreneaux({ du: '2027-01-01', au: '2027-02-15' }, identite(donnees.membres.lea, 'membre'), dependances);
    expect(reponse.isError).toBe(true);
    expect(reponse.content).toEqual([{ type: 'text', text: 'La période demandée couvre 46 jours : 31 au plus par demande.' }]);
  });
});
