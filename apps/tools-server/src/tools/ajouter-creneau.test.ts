/**
 * Tests de ajouter_creneau sur la base de test, horloge figée (samedi 12 décembre 2026, 9 h). Aucun appel au modèle.
 * Ils vérifient ce qui est réellement écrit en base. SPEC.md, « Le responsable et ses créneaux », « Outils »
 * et « Validation humaine » (décisions du 14 décembre 2026).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import { ajouterCreneauResultatSchema, type AjouterCreneauParametres, type AjouterCreneauResultat } from '@creno/shared';
import { courriersRecus } from '../../tests/boite-mail.js';
import { JEUX_METEO, sourceMeteoSimulee } from '../../tests/fixtures/meteo.js';
import {
  creneauEnBase,
  identite,
  idLieuDeTest,
  lignesDuJournal,
  MAINTENANT_TEST,
  nombreDeLignes,
  ouvrirDependances,
  preparerDonnees,
  type DonneesDeTest,
} from '../../tests/donnees-de-test.js';
import { ajouterCreneau } from './ajouter-creneau.js';

let donnees: DonneesDeTest;
let liegeSalle: number;
const fermetures: (() => Promise<void>)[] = [];

beforeEach(async () => {
  donnees = await preparerDonnees();
  figerHorloge(MAINTENANT_TEST);
  liegeSalle = await idLieuDeTest('Liège', 'salle');
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
  retablirHorloge();
});

type Origine = 'chat' | 'page' | 'confirmation';

/** Un cours débutant, dimanche 20 décembre de 18 h à 20 h, à Liège en salle, 8 places. */
function cours(changements: Partial<AjouterCreneauParametres> = {}): AjouterCreneauParametres {
  return {
    titre: 'Cours débutant',
    type: 'cours',
    lieuId: liegeSalle,
    jour: '2026-12-20',
    heureDebut: '18:00',
    heureFin: '20:00',
    niveauRequis: 'debutant',
    nombrePlaces: 8,
    ...changements,
  };
}

async function appeler(parametres: AjouterCreneauParametres, origine: Origine = 'chat', qui = donnees.membres.chef, profil: 'membre' | 'responsable' = 'responsable') {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
  fermetures.push(fermer);
  return ajouterCreneau(parametres, identite(qui, profil, origine), dependances);
}

async function ajouter(parametres: AjouterCreneauParametres, origine: Origine = 'chat'): Promise<AjouterCreneauResultat> {
  const reponse = await appeler(parametres, origine);
  expect(reponse.isError).toBeFalsy();
  return ajouterCreneauResultatSchema.parse(reponse.structuredContent);
}

const LIGNE_COURS = '« Cours débutant » (cours), dimanche 20 décembre 2026, de 18:00 à 20:00, Liège, salle ; niveau Débutant, 8 places.';

describe('vérification à blanc, puis écriture après le clic', () => {
  it('à blanc, depuis le chat ou une page : résumé écrit par le code, rien n’est écrit', async () => {
    const avant = await nombreDeLignes('creneaux');
    for (const origine of ['chat', 'page'] as const) {
      expect(await ajouter(cours(), origine)).toEqual({
        statut: 'a_confirmer',
        creneauId: null,
        resume: `Ajouter ${LIGNE_COURS}`,
        avertissements: [],
        raisonRefus: null,
      });
    }
    expect(await nombreDeLignes('creneaux')).toBe(avant);
  });

  it('après le clic : le créneau est écrit, ouvert, à l’heure de Bruxelles ; aucun e-mail', async () => {
    const resultat = await ajouter(cours(), 'confirmation');
    expect(resultat.statut).toBe('ajoute');
    expect(resultat.resume).toBe(`Ajouté : ${LIGNE_COURS}`);
    expect(await creneauEnBase(resultat.creneauId ?? 0)).toEqual({
      titre: 'Cours débutant',
      type: 'cours',
      lieu_id: String(liegeSalle),
      debut: new Date('2026-12-20T17:00:00Z'),
      fin: new Date('2026-12-20T19:00:00Z'),
      niveau_requis: 'debutant',
      nombre_places: 8,
      statut: 'ouvert',
    });
    expect(await courriersRecus()).toEqual([]);
  });

  it('en été, le code compte deux heures de décalage, pas une', async () => {
    const resultat = await ajouter(cours({ jour: '2027-06-12' }), 'confirmation');
    expect((await creneauEnBase(resultat.creneauId ?? 0))?.debut).toEqual(new Date('2027-06-12T16:00:00Z'));
  });

  it('deux créneaux au même lieu et à la même heure : permis', async () => {
    const premier = await ajouter(cours(), 'confirmation');
    const second = await ajouter(cours({ titre: 'Cours bis' }), 'confirmation');
    expect([premier.statut, second.statut]).toEqual(['ajoute', 'ajoute']);
  });
});

describe('refusé par les règles : rien n’est écrit', () => {
  it.each([
    ['une sortie en salle', { type: 'sortie' }, 'sortie_hors_falaise'],
    ['une fin avant le début', { heureFin: '17:00' }, 'horaires_invalides'],
    ['une fin égale au début', { heureFin: '18:00' }, 'horaires_invalides'],
    ['une séance commencée ce matin', { jour: '2026-12-12', heureDebut: '08:00', heureFin: '10:00' }, 'debut_passe'],
    ['une séance d’hier', { jour: '2026-12-11' }, 'debut_passe'],
    ['un lieu inconnu', { lieuId: 999_999 }, 'lieu_introuvable'],
  ] as const)('%s', async (_, changements, raison) => {
    const avant = await nombreDeLignes('creneaux');
    const resultat = await ajouter(cours(changements), 'confirmation');
    expect(resultat.statut).toBe('refuse');
    expect(resultat.raisonRefus).toBe(raison);
    expect(resultat.creneauId).toBeNull();
    expect(await nombreDeLignes('creneaux')).toBe(avant);
  });

  it('une sortie en falaise est permise', async () => {
    const falaise = await idLieuDeTest('Rochers de Freÿr', 'falaise');
    expect((await ajouter(cours({ type: 'sortie', lieuId: falaise }))).statut).toBe('a_confirmer');
  });

  it('revérifié au clic : permis à blanc à 9 h pour 10 h, refusé au clic à 10 h 30', async () => {
    const parametres = cours({ jour: '2026-12-12', heureDebut: '10:00', heureFin: '12:00' });
    expect((await ajouter(parametres)).statut).toBe('a_confirmer');
    figerHorloge('2026-12-12T10:30:00+01:00');
    const avant = await nombreDeLignes('creneaux');
    expect((await ajouter(parametres, 'confirmation')).raisonRefus).toBe('debut_passe');
    expect(await nombreDeLignes('creneaux')).toBe(avant);
  });
});

describe('réservé au responsable', () => {
  it('un membre, même après un « clic » : refusé, rien n’est écrit, au journal', async () => {
    const avant = await nombreDeLignes('creneaux');
    const reponse = await appeler(cours(), 'confirmation', donnees.membres.lea, 'membre');
    expect(reponse.isError).toBe(true);
    expect(reponse.structuredContent).toBeUndefined();
    expect(await nombreDeLignes('creneaux')).toBe(avant);
    expect(await lignesDuJournal('refus_garde_fou')).toContainEqual({ garde: 'profil', outil: 'ajouter_creneau', profil: 'membre' });
  });

  it('un jeton « responsable » pour un compte membre en base : refusé', async () => {
    const avant = await nombreDeLignes('creneaux');
    const reponse = await appeler(cours(), 'confirmation', donnees.membres.lea, 'responsable');
    expect(reponse.isError).toBe(true);
    expect(await nombreDeLignes('creneaux')).toBe(avant);
  });
});
