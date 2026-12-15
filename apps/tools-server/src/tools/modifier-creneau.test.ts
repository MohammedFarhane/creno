/**
 * Tests de modifier_creneau sur la base de test, horloge figée (samedi 12 décembre 2026, 9 h), avec le Mailpit de
 * test. Aucun appel au modèle. Ils vérifient ce qui est réellement écrit en base et réellement reçu par e-mail.
 * SPEC.md, « Le responsable et ses créneaux » et « Validation humaine » (décisions du 14 décembre 2026).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { figerHorloge, retablirHorloge, type Poste } from '@creno/server-kit';
import { modifierCreneauResultatSchema, type ModifierCreneauParametres, type ModifierCreneauResultat } from '@creno/shared';
import { courriersRecus } from '../../tests/boite-mail.js';
import { JEUX_METEO, sourceMeteoSimulee } from '../../tests/fixtures/meteo.js';
import {
  ajouterReservationDeTest,
  creneauEnBase,
  identite,
  lignesDuJournal,
  MAINTENANT_TEST,
  ouvrirDependances,
  posteEnPanne,
  preparerDonnees,
  statutsDesReservations,
  type DonneesDeTest,
} from '../../tests/donnees-de-test.js';
import { modifierCreneau } from './modifier-creneau.js';

let donnees: DonneesDeTest;
/** Réservations sur la « Grimpe libre du dimanche » (13 décembre, 10 h-12 h) : Léa (intermédiaire) et Tom (débutant). */
let reservations: number[];
const fermetures: (() => Promise<void>)[] = [];

beforeEach(async () => {
  donnees = await preparerDonnees(); // vide aussi la boîte du Mailpit de test
  figerHorloge(MAINTENANT_TEST);
  reservations = [
    await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.salleDemain),
    await ajouterReservationDeTest(donnees.membres.tom, donnees.creneaux.salleDemain),
  ];
  // Tom a aussi le « Cours technique », le même dimanche de 11 h à 13 h.
  await ajouterReservationDeTest(donnees.membres.tom, donnees.creneaux.chevauche);
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
  retablirHorloge();
});

type Origine = 'chat' | 'page' | 'confirmation';

async function appeler(
  parametres: ModifierCreneauParametres,
  origine: Origine = 'chat',
  options: { qui?: number; profil?: 'membre' | 'responsable'; poste?: Poste } = {},
) {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps), options.poste);
  fermetures.push(fermer);
  return modifierCreneau(parametres, identite(options.qui ?? donnees.membres.chef, options.profil ?? 'responsable', origine), dependances);
}

async function modifier(parametres: ModifierCreneauParametres, origine: Origine = 'chat', poste?: Poste): Promise<ModifierCreneauResultat> {
  const reponse = await appeler(parametres, origine, { poste });
  expect(reponse.isError).toBeFalsy();
  return modifierCreneauResultatSchema.parse(reponse.structuredContent);
}

const SALLE_AVANT = '« Grimpe libre du dimanche » (séance libre), dimanche 13 décembre 2026, de 10:00 à 12:00, Liège, salle';
const HORAIRE = 'Horaire : dimanche 13 décembre 2026, de 12:00 à 14:00 (au lieu de dimanche 13 décembre 2026, de 10:00 à 12:00)';
const NIVEAU = 'Niveau requis : Intermédiaire (au lieu de Débutant)';

/** Midi à 14 h, niveau intermédiaire : Tom n'a plus le niveau, et sa séance de 11 h la chevauche. */
function midiIntermediaire(): ModifierCreneauParametres {
  return { creneauId: donnees.creneaux.salleDemain, heureDebut: '12:00', heureFin: '14:00', niveauRequis: 'intermediaire' };
}

describe('vérification à blanc, puis écriture après le clic', () => {
  it('à blanc : seulement ce qui change, inscrits non conformes nommés, rien n’est écrit ni envoyé', async () => {
    expect(await modifier(midiIntermediaire())).toEqual({
      statut: 'a_confirmer',
      creneauId: donnees.creneaux.salleDemain,
      resume:
        `Modifier ${SALLE_AVANT}, avec ces changements :\n- ${HORAIRE}\n- ${NIVEAU}\n` +
        'Les inscrits gardent leur réservation et seront prévenus par e-mail.',
      avertissements: [
        'Tom Dubois a le niveau Débutant, en dessous du niveau Intermédiaire : sa réservation est gardée.',
        'Tom Dubois a déjà une séance à ce moment-là (« Cours technique », dimanche 13 décembre 2026, de 11:00 à 13:00) : sa réservation est gardée.',
      ],
      raisonRefus: null,
    });
    expect((await creneauEnBase(donnees.creneaux.salleDemain))?.niveau_requis).toBe('debutant');
    expect(await courriersRecus()).toEqual([]);
  });

  it('après le clic : créneau modifié, réservations gardées, un e-mail à chaque inscrit avec seulement ce qui change', async () => {
    const resultat = await modifier(midiIntermediaire(), 'confirmation');
    expect(resultat.statut).toBe('modifie');
    expect(resultat.resume.startsWith(`Modifié : ${SALLE_AVANT}`)).toBe(true);
    expect(resultat.avertissements).toHaveLength(2);
    expect(await creneauEnBase(donnees.creneaux.salleDemain)).toMatchObject({
      debut: new Date('2026-12-13T11:00:00Z'),
      fin: new Date('2026-12-13T13:00:00Z'),
      niveau_requis: 'intermediaire',
      titre: 'Grimpe libre du dimanche',
      nombre_places: 8,
      statut: 'ouvert',
    });
    expect(await statutsDesReservations(reservations)).toEqual(['active', 'active']);

    const recus = (await courriersRecus()).sort((x, y) => (x.destinataires[0] ?? '').localeCompare(y.destinataires[0] ?? ''));
    expect(recus.map((courrier) => courrier.destinataires)).toEqual([['lea@example.org'], ['tom@example.org']]);
    expect(recus[0]).toMatchObject({
      sujet: 'Séance modifiée : Grimpe libre du dimanche',
      texte:
        `Bonjour Léa Martin,\n\nLe responsable du club a modifié une séance que tu as réservée :\n${SALLE_AVANT}.\n\n` +
        `Ce qui change :\n- ${HORAIRE}\n- ${NIVEAU}\n\nTa réservation est gardée.\n\nÀ bientôt,\nVerticalSquad Club`,
    });
    expect(recus[1]?.texte).toContain('Bonjour Tom Dubois,');
  });

  it('seuls les champs donnés changent : le jour seul garde les heures ; les places seules, une ligne', async () => {
    await modifier({ creneauId: donnees.creneaux.salleDemain, jour: '2026-12-20' }, 'confirmation');
    expect(await creneauEnBase(donnees.creneaux.salleDemain)).toMatchObject({
      debut: new Date('2026-12-20T09:00:00Z'),
      fin: new Date('2026-12-20T11:00:00Z'),
      niveau_requis: 'debutant',
    });

    const places = await modifier({ creneauId: donnees.creneaux.salleDemain, nombrePlaces: 10 });
    expect(places.resume.split('\n').filter((ligne) => ligne.startsWith('- '))).toEqual(['- Places : 10 (au lieu de 8)']);
    expect(places.avertissements).toEqual([]);
  });

  it('créneau sans inscrit : aucun e-mail, pas de ligne sur les inscrits', async () => {
    const resultat = await modifier({ creneauId: donnees.creneaux.pro, titre: 'Cours expert du mercredi' }, 'confirmation');
    expect(resultat.statut).toBe('modifie');
    expect(resultat.resume).not.toContain('inscrits');
    expect(await courriersRecus()).toEqual([]);
  });
});

describe('refusé par les règles : rien n’est écrit ni envoyé', () => {
  it.each([
    ['créneau inconnu', null, { nombrePlaces: 10 }, 'creneau_introuvable'],
    ['créneau annulé', 'annule', { nombrePlaces: 10 }, 'creneau_annule'],
    ['séance commencée', 'commence', { nombrePlaces: 10 }, 'seance_commencee'],
    ['rien ne change', 'salleDemain', { titre: 'Grimpe libre du dimanche', nombrePlaces: 8 }, 'aucun_changement'],
    ['moins de places que les 2 réservations', 'salleDemain', { nombrePlaces: 1 }, 'places_insuffisantes'],
    ['une sortie en salle', 'salleDemain', { type: 'sortie' }, 'sortie_hors_falaise'],
    ['une fin avant le début', 'salleDemain', { heureFin: '09:00' }, 'horaires_invalides'],
    ['un jour passé', 'salleDemain', { jour: '2026-12-11' }, 'debut_passe'],
    ['un lieu inconnu', 'salleDemain', { lieuId: 999_999 }, 'lieu_introuvable'],
  ] as const)('%s', async (_, nomCreneau, champs, raison) => {
    const creneauId = nomCreneau === null ? 999_999 : donnees.creneaux[nomCreneau];
    const avant = await creneauEnBase(creneauId);
    const resultat = await modifier({ ...champs, creneauId }, 'confirmation');
    expect(resultat.statut).toBe('refuse');
    expect(resultat.raisonRefus).toBe(raison);
    expect(await creneauEnBase(creneauId)).toEqual(avant);
    expect(await courriersRecus()).toEqual([]);
  });

  it('revérifié au clic : 2 places permises à blanc, refusées au clic après une troisième réservation', async () => {
    const parametres = { creneauId: donnees.creneaux.salleDemain, nombrePlaces: 2 };
    expect((await modifier(parametres)).statut).toBe('a_confirmer');
    await ajouterReservationDeTest(donnees.membres.zoe, donnees.creneaux.salleDemain);
    expect((await modifier(parametres, 'confirmation')).raisonRefus).toBe('places_insuffisantes');
    expect((await creneauEnBase(donnees.creneaux.salleDemain))?.nombre_places).toBe(8);
  });
});

describe('serveur d’e-mails en panne (décision du 14 décembre 2026)', () => {
  it('modification faite quand même ; le responsable voit le nom des inscrits non prévenus ; journal sans adresse', async () => {
    const resultat = await modifier(midiIntermediaire(), 'confirmation', posteEnPanne());
    expect(resultat.statut).toBe('modifie');
    expect(resultat.avertissements.at(-1)).toBe(
      'Problème technique : l’e-mail d’avis n’a pas pu être envoyé à Léa Martin et Tom Dubois, mais la modification est bien enregistrée.',
    );
    expect((await creneauEnBase(donnees.creneaux.salleDemain))?.niveau_requis).toBe('intermediaire');
    const erreurs = (await lignesDuJournal('erreur')).filter((contenu) => contenu['source'] === 'email');
    expect(erreurs.map((contenu) => contenu['sorte'])).toEqual(['avis_creneau_modifie', 'avis_creneau_modifie']);
    expect(JSON.stringify(erreurs)).not.toContain('@');
  });
});

describe('réservé au responsable', () => {
  it('un membre, même après un « clic » : refusé, rien n’est écrit, au journal', async () => {
    const reponse = await appeler(midiIntermediaire(), 'confirmation', { qui: donnees.membres.lea, profil: 'membre' });
    expect(reponse.isError).toBe(true);
    expect((await creneauEnBase(donnees.creneaux.salleDemain))?.niveau_requis).toBe('debutant');
    expect(await lignesDuJournal('refus_garde_fou')).toContainEqual({ garde: 'profil', outil: 'modifier_creneau', profil: 'membre' });
  });
});
