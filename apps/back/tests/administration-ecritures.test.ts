/**
 * Tests des écritures de la page d'administration (sous-étape 2.7b) : lieux du formulaire, puis ajouter, modifier et
 * annuler un créneau. La page propose, le clic sur « Confirmer » écrit, par la même route que le chat.
 * Vrai serveur d'outils sur la base de test, horloge figée, Mailpit de test, aucun appel au modèle.
 * SPEC.md, « Sur les pages » et « Validation humaine » (décisions du 14 décembre 2026).
 */
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import { actionEnAttenteSchema, listerLieuxResultatSchema, type ActionEnAttente } from '@creno/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { courriersRecus } from '../../tools-server/tests/boite-mail.js';
import {
  ajouterReservationDeTest,
  creneauEnBase,
  idLieuDeTest,
  lignesDuJournal,
  MAINTENANT_TEST,
  nombreDeLignes,
  statutsDesReservations,
} from '../../tools-server/tests/donnees-de-test.js';
import { TEXTE_PROPOSITION_INDISPONIBLE } from '../src/api/administration.js';
import { MODELE_INTERDIT } from './back-de-test.js';
import { cliquer, proposer, statutDe } from './bouton-de-test.js';
import { demarrerChat, type ChatDeTest } from './chat-de-test.js';

let chat: ChatDeTest;
/** Cookie de session du responsable, ouvert une fois : toutes ses propositions partagent sa conversation. */
let chef: string;

beforeAll(async () => {
  chat = await demarrerChat();
  figerHorloge(MAINTENANT_TEST);
  chef = await chat.seConnecter('chef');
});

beforeEach(() => {
  figerHorloge(MAINTENANT_TEST);
  chat.utiliserModele(MODELE_INTERDIT); // la page n'appelle jamais le modèle
  chat.couperOutils(false);
});

afterAll(async () => {
  retablirHorloge();
  await chat.fermer();
});

/** Un ajout valable : lundi 21 décembre 2026, en salle à Namur. */
async function ajoutValable(titre: string) {
  return {
    titre,
    type: 'cours',
    lieuId: await idLieuDeTest('Namur', 'salle'),
    jour: '2026-12-21',
    heureDebut: '18:00',
    heureFin: '20:00',
    niveauRequis: 'debutant',
    nombrePlaces: 6,
  };
}

/** Envoie une proposition de la page et rend son statut et son corps. */
async function proposerSurLaPage(chemin: 'ajout' | 'modification' | 'annulation', corps: unknown, cookie = chef) {
  const reponse = await chat.poster(cookie, `/api/administration/creneaux/${chemin}`, corps);
  return { statut: reponse.status, corps: (await reponse.json()) as unknown };
}

/** Une proposition acceptée : 200 et l'action à confirmer. */
async function propositionAcceptee(chemin: 'ajout' | 'modification' | 'annulation', corps: unknown): Promise<ActionEnAttente> {
  const { statut, corps: action } = await proposerSurLaPage(chemin, corps);
  expect(statut).toBe(200);
  return actionEnAttenteSchema.parse(action);
}

/** Les appels d'outils envoyés pendant `travail`. */
async function appelsPendant(travail: () => Promise<unknown>) {
  const avant = chat.appelsOutils.length;
  await travail();
  return chat.appelsOutils.slice(avant);
}

/** E-mails reçus par cette adresse dont le sujet commence ainsi. */
async function courriersPour(adresse: string, debutSujet: string) {
  return (await courriersRecus()).filter((courrier) => courrier.a.includes(adresse) && courrier.sujet.startsWith(debutSujet));
}

describe('lieux du formulaire', () => {
  it('le responsable reçoit les lieux, par l’outil lister_lieux, origine « page »', async () => {
    let corps: unknown;
    const appels = await appelsPendant(async () => {
      const reponse = await chat.lire(chef, '/api/administration/lieux');
      expect(reponse.status).toBe(200);
      corps = await reponse.json();
    });
    const { lieux } = listerLieuxResultatSchema.parse(corps);
    expect(lieux).toContainEqual(expect.objectContaining({ site: 'Namur', espace: 'salle' }));
    expect(appels.map((appel) => [appel.outil, appel.identite.origine])).toEqual([['lister_lieux', 'page']]);
  });

  it('un membre : 403, sans appel au serveur d’outils', async () => {
    const lea = await chat.seConnecter('lea');
    const appels = await appelsPendant(async () => {
      expect((await chat.lire(lea, '/api/administration/lieux')).status).toBe(403);
    });
    expect(appels).toEqual([]);
  });
});

describe('proposer, puis confirmer par le bouton', () => {
  it('ajout : vérifié à blanc avec l’origine « page », rien d’écrit avant le clic, écrit au clic', async () => {
    const parametres = await ajoutValable('Cours ajouté par la page');
    const avant = await nombreDeLignes('creneaux');
    let action: ActionEnAttente | undefined;
    const appels = await appelsPendant(async () => {
      action = await propositionAcceptee('ajout', parametres);
    });
    expect(action?.resume).toBe(
      'Ajouter « Cours ajouté par la page » (cours), lundi 21 décembre 2026, de 18:00 à 20:00, Namur, salle ; niveau Débutant, 6 places.',
    );
    expect(appels).toEqual([
      {
        identite: { membreId: chat.donnees.membres.chef, profil: 'responsable', origine: 'page' },
        outil: 'ajouter_creneau',
        parametres,
      },
    ]);
    expect(await nombreDeLignes('creneaux')).toBe(avant);
    // Noté au journal sans identifiant d'appel : le chat ne le rejouera pas au modèle.
    expect(await lignesDuJournal('appel_outil')).toContainEqual(
      expect.objectContaining({ origine: 'page', outil: 'ajouter_creneau', erreur: false }),
    );

    const clic = await cliquer(chat, chef, action?.id as string);
    expect(clic.resultat).toBe('effectue');
    expect(clic.texte).toMatch(/^Ajouté : « Cours ajouté par la page »/);
    expect(await nombreDeLignes('creneaux')).toBe(avant + 1);
  });

  it('modification : seuls les champs envoyés changent ; réservation gardée, e-mail à l’inscrit', async () => {
    const creneau = await chat.creerCreneau();
    const deTom = await ajouterReservationDeTest(chat.donnees.membres.tom, creneau);
    const action = await propositionAcceptee('modification', { creneauId: creneau, nombrePlaces: 12 });
    expect(action.resume).toContain('- Places : 12 (au lieu de 8)');
    expect((await creneauEnBase(creneau))?.nombre_places).toBe(8);

    expect((await cliquer(chat, chef, action.id)).resultat).toBe('effectue');
    expect((await creneauEnBase(creneau))?.nombre_places).toBe(12);
    expect(await statutsDesReservations([deTom])).toEqual(['active']);
    expect(await courriersPour('tom@example.org', 'Séance modifiée')).toHaveLength(1);
  });

  it('annulation : créneau et réservation annulés au clic, e-mail à l’inscrit', async () => {
    const creneau = await chat.creerCreneau();
    const deLea = await ajouterReservationDeTest(chat.donnees.membres.lea, creneau);
    const action = await propositionAcceptee('annulation', { creneauId: creneau });
    expect(action.resume).toContain('Sa réservation sera annulée et l’inscrit prévenu par e-mail.');
    expect((await creneauEnBase(creneau))?.statut).toBe('ouvert');

    expect((await cliquer(chat, chef, action.id)).resultat).toBe('effectue');
    expect((await creneauEnBase(creneau))?.statut).toBe('annule');
    expect(await statutsDesReservations([deLea])).toEqual(['annulee']);
    expect(await courriersPour('lea@example.org', 'Séance annulée')).toHaveLength(1);
  });

  it('« Annuler » sur la proposition : rien n’est écrit', async () => {
    const creneau = await chat.creerCreneau();
    const action = await propositionAcceptee('annulation', { creneauId: creneau });
    expect((await cliquer(chat, chef, action.id, 'annuler')).resultat).toBe('abandonne');
    expect((await creneauEnBase(creneau))?.statut).toBe('ouvert');
  });

  it('double clic : un seul créneau ajouté', async () => {
    const action = await propositionAcceptee('ajout', await ajoutValable('Cours du double clic'));
    const avant = await nombreDeLignes('creneaux');
    const demande = { actionId: action.id, decision: 'confirmer' };
    const reponses = await Promise.all([chat.cliquer(chef, demande), chat.cliquer(chef, demande)]);
    const resultats = await Promise.all(reponses.map(async (reponse) => ((await reponse.json()) as { resultat: string }).resultat));
    expect(resultats.sort()).toEqual(['effectue', 'refuse']);
    expect(await nombreDeLignes('creneaux')).toBe(avant + 1);
  });

  it('le chat et la page partagent une seule action en attente : la proposition de la page remplace celle du chat', async () => {
    const creneau = await chat.creerCreneau();
    const duChat = await proposer(chat, chef, creneau); // le faux modèle propose de réserver
    const deLaPage = await propositionAcceptee('annulation', { creneauId: creneau });
    expect(await statutDe(chat, duChat.id)).toBe('remplacee');
    expect((await cliquer(chat, chef, duChat.id)).resultat).toBe('refuse');
    expect(await statutDe(chat, deLaPage.id)).toBe('en_attente');
  });
});

describe('refus du serveur d’outils : 422 avec son texte, rien en attente', () => {
  it.each([
    ['ajout dans le passé', 'ajout', { jour: '2026-12-11' }, 'avant maintenant'],
    ['modification qui ne change rien', 'modification', null, 'change'],
    ['annulation d’un créneau déjà annulé', 'annulation', null, 'déjà annulé'],
  ] as const)('%s', async (_cas, chemin, changement, extrait) => {
    let corps: unknown;
    if (chemin === 'ajout') {
      corps = { ...(await ajoutValable('Cours refusé')), ...changement };
    } else if (chemin === 'modification') {
      corps = { creneauId: chat.donnees.creneaux.complet, nombrePlaces: 1 };
    } else {
      corps = { creneauId: chat.donnees.creneaux.annule };
    }
    const avant = await nombreDeLignes('creneaux');
    const { statut, corps: refus } = await proposerSurLaPage(chemin, corps);
    expect(statut).toBe(422);
    expect(refus).toEqual({ erreur: 'demande_refusee', message: expect.stringContaining(extrait) });
    expect(await nombreDeLignes('creneaux')).toBe(avant);
  });
});

describe('demandes refusées par le back, sans appel au serveur d’outils', () => {
  /** Un ajout bien formé : le back le refuse ici pour un seul défaut à la fois, avant tout appel. */
  const AJOUT = { titre: 'x', type: 'cours', lieuId: 1, jour: '2026-12-21', heureDebut: '18:00', heureFin: '20:00', niveauRequis: 'debutant', nombrePlaces: 6 };
  const { heureFin: _sansFin, ...ajoutSansFin } = AJOUT;

  it.each([
    ['ajout sans heure de fin', 'ajout', ajoutSansFin],
    ['ajout avec un membre visé glissé', 'ajout', { ...AJOUT, membreViseId: 1 }],
    ['modification avec un numéro en texte', 'modification', { creneauId: '12', nombrePlaces: 3 }],
    ['modification avec un membre visé glissé', 'modification', { creneauId: 12, nombrePlaces: 3, membreViseId: 1 }],
    ['annulation avec un champ en trop', 'annulation', { creneauId: 12, raison: 'pluie' }],
    ['annulation sans créneau', 'annulation', {}],
  ] as const)('%s : 400', async (_cas, chemin, corps) => {
    let lu: { statut: number; corps: unknown } | undefined;
    const appels = await appelsPendant(async () => {
      lu = await proposerSurLaPage(chemin, corps);
    });
    expect(lu).toEqual({ statut: 400, corps: { erreur: 'demande_invalide', message: 'Demande invalide.' } });
    expect(appels).toEqual([]);
  });

  it('un membre : 403, sans appel au serveur d’outils, rien d’ajouté', async () => {
    const lea = await chat.seConnecter('lea');
    const avant = await nombreDeLignes('creneaux');
    const parametres = await ajoutValable('Cours du membre');
    let statut = 0;
    const appels = await appelsPendant(async () => {
      statut = (await proposerSurLaPage('ajout', parametres, lea)).statut;
    });
    expect(statut).toBe(403);
    expect(appels).toEqual([]);
    expect(await nombreDeLignes('creneaux')).toBe(avant);
  });

  it('depuis un autre site : 403, sans appel au serveur d’outils', async () => {
    const parametres = await ajoutValable('Cours venu d’ailleurs');
    let statut = 0;
    const appels = await appelsPendant(async () => {
      statut = (await chat.poster(chef, '/api/administration/creneaux/ajout', parametres, 'https://autre-site.example')).status;
    });
    expect(statut).toBe(403);
    expect(appels).toEqual([]);
  });

  it('sans session : 401', async () => {
    expect((await chat.poster(null, '/api/administration/creneaux/annulation', { creneauId: 1 })).status).toBe(401);
  });
});

describe('panne', () => {
  it('serveur d’outils coupé : 503 avec un texte écrit par le code, aucune action en attente', async () => {
    chat.couperOutils(true);
    const avant = await chat.db.query<{ n: string }>("SELECT count(*) AS n FROM actions_en_attente WHERE statut = 'en_attente'");
    const { statut, corps } = await proposerSurLaPage('annulation', { creneauId: chat.donnees.creneaux.pro });
    expect(statut).toBe(503);
    expect(corps).toEqual({ erreur: 'service_indisponible', message: TEXTE_PROPOSITION_INDISPONIBLE });
    const apres = await chat.db.query<{ n: string }>("SELECT count(*) AS n FROM actions_en_attente WHERE statut = 'en_attente'");
    expect(apres.rows[0]?.n).toBe(avant.rows[0]?.n);
  });
});
