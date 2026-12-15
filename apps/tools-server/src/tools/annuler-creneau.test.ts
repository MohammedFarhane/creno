/**
 * Tests de annuler_creneau sur la base de test, horloge figée (samedi 12 décembre 2026, 9 h), avec le Mailpit de
 * test. Aucun appel au modèle. Ils vérifient ce qui est réellement écrit en base et réellement reçu par e-mail.
 * SPEC.md, « Le responsable et ses créneaux », « Par e-mail » et « Validation humaine » (décisions du 14 décembre 2026).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { figerHorloge, retablirHorloge, type Poste } from '@creno/server-kit';
import { annulerCreneauResultatSchema, type AnnulerCreneauResultat } from '@creno/shared';
import { ouvrirPool } from '../../tests/base-de-test.js';
import { courriersRecus } from '../../tests/boite-mail.js';
import { JEUX_METEO, sourceMeteoSimulee } from '../../tests/fixtures/meteo.js';
import {
  ajouterMembreDeTest,
  ajouterReservationDeTest,
  creneauEnBase,
  identite,
  lignesDuJournal,
  MAINTENANT_TEST,
  nombreDeLignes,
  ouvrirDependances,
  posteEnPanne,
  preparerDonnees,
  statutsDesReservations,
  type DonneesDeTest,
} from '../../tests/donnees-de-test.js';
import { annulerCreneau } from './annuler-creneau.js';

let donnees: DonneesDeTest;
/** Sur la « Grimpe libre du dimanche » : Léa et Tom actives, et une réservation de Zoé déjà annulée. */
let reservations: { lea: number; tom: number; zoeAnnulee: number };
const fermetures: (() => Promise<void>)[] = [];

beforeEach(async () => {
  donnees = await preparerDonnees(); // vide aussi la boîte du Mailpit de test
  figerHorloge(MAINTENANT_TEST);
  const creneau = donnees.creneaux.salleDemain;
  reservations = {
    lea: await ajouterReservationDeTest(donnees.membres.lea, creneau),
    tom: await ajouterReservationDeTest(donnees.membres.tom, creneau),
    zoeAnnulee: await ajouterReservationDeTest(donnees.membres.zoe, creneau),
  };
  await executer("UPDATE reservations SET statut = 'annulee' WHERE id = $1", [reservations.zoeAnnulee]);
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
  retablirHorloge();
});

/** Une requête avec le compte administrateur, pour préparer un cas. */
async function executer(sql: string, valeurs: unknown[]): Promise<void> {
  const admin = ouvrirPool('admin');
  await admin.query(sql, valeurs);
  await admin.end();
}

type Origine = 'chat' | 'page' | 'confirmation';

async function appeler(
  creneauId: number,
  origine: Origine = 'chat',
  options: { qui?: number; profil?: 'membre' | 'responsable'; poste?: Poste } = {},
) {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps), options.poste);
  fermetures.push(fermer);
  return annulerCreneau({ creneauId }, identite(options.qui ?? donnees.membres.chef, options.profil ?? 'responsable', origine), dependances);
}

async function annuler(creneauId: number, origine: Origine = 'chat', poste?: Poste): Promise<AnnulerCreneauResultat> {
  const reponse = await appeler(creneauId, origine, { poste });
  expect(reponse.isError).toBeFalsy();
  return annulerCreneauResultatSchema.parse(reponse.structuredContent);
}

const SALLE = '« Grimpe libre du dimanche » (séance libre), dimanche 13 décembre 2026, de 10:00 à 12:00, Liège, salle';

describe('vérification à blanc, puis écriture après le clic', () => {
  it('à blanc : résumé écrit par le code, avec les réservations actives seulement ; rien n’est écrit ni envoyé', async () => {
    expect(await annuler(donnees.creneaux.salleDemain)).toEqual({
      statut: 'a_confirmer',
      creneauId: donnees.creneaux.salleDemain,
      resume: `Annuler ${SALLE}.\nSes 2 réservations seront annulées et les inscrits prévenus par e-mail.`,
      avertissements: [],
      raisonRefus: null,
    });
    expect((await creneauEnBase(donnees.creneaux.salleDemain))?.statut).toBe('ouvert');
    expect(await courriersRecus()).toEqual([]);
  });

  it('après le clic : créneau et réservations annulés par leur statut, rien supprimé, un e-mail à chaque inscrit', async () => {
    const lignes = { creneaux: await nombreDeLignes('creneaux'), reservations: await nombreDeLignes('reservations') };
    const resultat = await annuler(donnees.creneaux.salleDemain, 'confirmation');
    expect(resultat).toEqual({
      statut: 'annule',
      creneauId: donnees.creneaux.salleDemain,
      resume: `Annulé : ${SALLE}.\n2 réservations annulées.`,
      avertissements: [],
      raisonRefus: null,
    });
    expect((await creneauEnBase(donnees.creneaux.salleDemain))?.statut).toBe('annule');
    expect(await statutsDesReservations([reservations.lea, reservations.tom, reservations.zoeAnnulee])).toEqual([
      'annulee',
      'annulee',
      'annulee',
    ]);
    expect({ creneaux: await nombreDeLignes('creneaux'), reservations: await nombreDeLignes('reservations') }).toEqual(lignes);

    const recus = (await courriersRecus()).sort((x, y) => (x.destinataires[0] ?? '').localeCompare(y.destinataires[0] ?? ''));
    expect(recus.map((courrier) => courrier.destinataires)).toEqual([['lea@example.org'], ['tom@example.org']]);
    expect(recus[0]).toMatchObject({
      sujet: 'Séance annulée : Grimpe libre du dimanche',
      texte: `Bonjour Léa Martin,\n\nLe responsable du club a annulé cette séance, et donc ta réservation :\n${SALLE}.\n\nÀ bientôt,\nVerticalSquad Club`,
    });
  });

  it('le responsable inscrit reçoit l’avis, et un figurant de la démonstration comme tout membre', async () => {
    const marc = await ajouterMembreDeTest('Marc Petit', 'marc.petit@verticalsquad.example', 'debutant');
    await ajouterReservationDeTest(marc, donnees.creneaux.pro);
    await ajouterReservationDeTest(donnees.membres.chef, donnees.creneaux.pro);
    const resultat = await annuler(donnees.creneaux.pro, 'confirmation');
    expect(resultat.resume).toContain('2 réservations annulées.');
    expect(resultat.avertissements).toEqual([]);
    const destinataires = (await courriersRecus()).map((courrier) => courrier.destinataires[0]).sort();
    expect(destinataires).toEqual(['chef@example.org', 'marc.petit@verticalsquad.example']);
  });

  it('créneau sans inscrit : annulé, aucun e-mail, pas de ligne sur les réservations', async () => {
    const resultat = await annuler(donnees.creneaux.lointain, 'confirmation');
    expect(resultat.resume).toBe(
      'Annulé : « Sortie à Beez » (sortie), lundi 28 décembre 2026, de 10:00 à 13:00, Rochers de Beez, falaise.',
    );
    expect(await courriersRecus()).toEqual([]);
  });
});

describe('refusé : rien n’est écrit ni envoyé', () => {
  it.each([
    ['créneau inconnu', null, 'creneau_introuvable'],
    ['créneau déjà annulé', 'annule', 'creneau_annule'],
    ['séance commencée', 'commence', 'seance_commencee'],
  ] as const)('%s', async (_, nomCreneau, raison) => {
    const creneauId = nomCreneau === null ? 999_999 : donnees.creneaux[nomCreneau];
    const avant = await creneauEnBase(creneauId);
    const resultat = await annuler(creneauId, 'confirmation');
    expect(resultat.statut).toBe('refuse');
    expect(resultat.raisonRefus).toBe(raison);
    expect(await creneauEnBase(creneauId)).toEqual(avant);
    expect(await courriersRecus()).toEqual([]);
  });

  it('revérifié au clic : permis à blanc, refusé au clic si le créneau a été annulé entre-temps', async () => {
    expect((await annuler(donnees.creneaux.salleDemain)).statut).toBe('a_confirmer');
    await executer("UPDATE creneaux SET statut = 'annule_meteo' WHERE id = $1", [donnees.creneaux.salleDemain]);
    expect((await annuler(donnees.creneaux.salleDemain, 'confirmation')).raisonRefus).toBe('creneau_annule');
    expect(await statutsDesReservations([reservations.lea])).toEqual(['active']);
    expect(await courriersRecus()).toEqual([]);
  });
});

describe('serveur d’e-mails en panne (décision du 14 décembre 2026)', () => {
  it('annulation faite quand même ; le responsable voit le nom des inscrits non prévenus', async () => {
    const resultat = await annuler(donnees.creneaux.salleDemain, 'confirmation', posteEnPanne());
    expect(resultat.statut).toBe('annule');
    expect(resultat.avertissements).toEqual([
      'Problème technique : l’e-mail d’avis n’a pas pu être envoyé à Léa Martin et Tom Dubois, mais l’annulation est bien enregistrée.',
    ]);
    expect((await creneauEnBase(donnees.creneaux.salleDemain))?.statut).toBe('annule');
    const erreurs = (await lignesDuJournal('erreur')).filter((contenu) => contenu['source'] === 'email');
    expect(erreurs.map((contenu) => contenu['sorte'])).toEqual(['avis_creneau_annule', 'avis_creneau_annule']);
  });
});

describe('réservé au responsable', () => {
  it('un membre, même après un « clic » : refusé, rien n’est écrit, au journal', async () => {
    const reponse = await appeler(donnees.creneaux.salleDemain, 'confirmation', { qui: donnees.membres.lea, profil: 'membre' });
    expect(reponse.isError).toBe(true);
    expect((await creneauEnBase(donnees.creneaux.salleDemain))?.statut).toBe('ouvert');
    expect(await lignesDuJournal('refus_garde_fou')).toContainEqual({ garde: 'profil', outil: 'annuler_creneau', profil: 'membre' });
  });

  it('un jeton « responsable » pour un compte membre en base : refusé', async () => {
    const reponse = await appeler(donnees.creneaux.salleDemain, 'confirmation', { qui: donnees.membres.lea, profil: 'responsable' });
    expect(reponse.isError).toBe(true);
    expect((await creneauEnBase(donnees.creneaux.salleDemain))?.statut).toBe('ouvert');
  });
});
