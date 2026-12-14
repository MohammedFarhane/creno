/**
 * Tests des routes de lecture de la page d'administration (sous-étape 2.7a) : créneaux d'une période et inscrits
 * d'un créneau. Vrai serveur d'outils sur la base de test, horloge figée, aucun appel au modèle.
 * SPEC.md, « Sur les pages » (décisions du 14 décembre 2026).
 */
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import { listeInscritsResultatSchema, listerCreneauxResultatSchema } from '@creno/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lignesDuJournal, MAINTENANT_TEST } from '../../tools-server/tests/donnees-de-test.js';
import { TEXTE_ADMINISTRATION_INDISPONIBLE } from '../src/api/administration.js';
import { MODELE_INTERDIT } from './back-de-test.js';
import { demarrerChat, type ChatDeTest } from './chat-de-test.js';

let chat: ChatDeTest;
/** Cookie de session du responsable, ouvert une fois. */
let chef: string;

/** La semaine de l'horloge des tests : du samedi 12 au vendredi 18 décembre 2026. */
const SEMAINE = '/api/administration/creneaux?du=2026-12-12&au=2026-12-18';

beforeAll(async () => {
  chat = await demarrerChat();
  chat.utiliserModele(MODELE_INTERDIT); // la page n'appelle jamais le modèle
  figerHorloge(MAINTENANT_TEST);
  chef = await chat.seConnecter('chef');
});

beforeEach(() => {
  figerHorloge(MAINTENANT_TEST);
  chat.couperOutils(false);
});

afterAll(async () => {
  retablirHorloge();
  await chat.fermer();
});

/** Les appels d'outils envoyés pendant `travail`. */
async function appelsPendant(travail: () => Promise<unknown>) {
  const avant = chat.appelsOutils.length;
  await travail();
  return chat.appelsOutils.slice(avant);
}

/** Lit une route et rend son statut et son corps. */
async function lire(cookie: string | null, chemin: string): Promise<{ statut: number; corps: unknown }> {
  const reponse = await chat.lire(cookie, chemin);
  return { statut: reponse.status, corps: await reponse.json() };
}

describe('créneaux de la semaine', () => {
  it('le responsable les voit tous, annulés compris, avec leur statut ; l’appel part à son nom, origine « page »', async () => {
    let lu: { statut: number; corps: unknown } | undefined;
    const appels = await appelsPendant(async () => {
      lu = await lire(chef, SEMAINE);
    });
    expect(lu?.statut).toBe(200);
    const { creneaux } = listerCreneauxResultatSchema.parse(lu?.corps);
    const ids = creneaux.map((creneau) => creneau.id);
    const { creneaux: attendus } = chat.donnees;
    expect(ids).toContain(attendus.murCeSoir);
    expect(ids).toContain(attendus.dernierePlace);
    expect(creneaux.find((creneau) => creneau.id === attendus.annule)?.statut).toBe('annule');
    expect(ids).not.toContain(attendus.commence); // déjà commencée : jamais listée
    expect(ids).not.toContain(attendus.lointain); // hors de la semaine
    expect(appels).toEqual([
      {
        identite: { membreId: chat.donnees.membres.chef, profil: 'responsable', origine: 'page' },
        outil: 'lister_creneaux',
        parametres: { du: '2026-12-12', au: '2026-12-18' },
      },
    ]);
  });

  it('période trop longue : 422 avec le texte du serveur d’outils, qui seul connaît la limite', async () => {
    const { statut, corps } = await lire(chef, '/api/administration/creneaux?du=2026-12-12&au=2027-01-31');
    expect(statut).toBe(422);
    expect(corps).toEqual({ erreur: 'demande_refusee', message: expect.stringContaining('31 au plus') });
  });

  it.each([
    ['une date mal écrite', '?du=demain&au=2026-12-18'],
    ['une date donnée deux fois', '?du=2026-12-12&du=2026-12-13&au=2026-12-18'],
    ['un paramètre en trop', '?du=2026-12-12&au=2026-12-18&membreViseId=1'],
  ])('%s : 400, sans appel au serveur d’outils', async (_cas, requete) => {
    let lu: { statut: number; corps: unknown } | undefined;
    const appels = await appelsPendant(async () => {
      lu = await lire(chef, `/api/administration/creneaux${requete}`);
    });
    expect(lu).toEqual({ statut: 400, corps: { erreur: 'demande_invalide', message: 'Demande invalide.' } });
    expect(appels).toEqual([]);
  });
});

describe('inscrits d’un créneau', () => {
  it('nom et niveau de chaque inscrit, avec le créneau qu’ils concernent', async () => {
    const { creneaux, membres } = chat.donnees;
    let lu: { statut: number; corps: unknown } | undefined;
    const appels = await appelsPendant(async () => {
      lu = await lire(chef, `/api/administration/creneaux/${creneaux.complet}/inscrits`);
    });
    expect(lu?.statut).toBe(200);
    const resultat = listeInscritsResultatSchema.parse(lu?.corps);
    expect(resultat.creneau.titre).toBe('Cours complet');
    expect(resultat.inscrits).toEqual([{ id: membres.zoe, nom: 'Zoé Lambert', niveau: 'professionnel' }]);
    expect(appels.map((appel) => [appel.outil, appel.parametres, appel.identite.origine])).toEqual([
      ['liste_inscrits', { creneauId: creneaux.complet }, 'page'],
    ]);
  });

  it('créneau inconnu : 422 avec le texte du serveur d’outils', async () => {
    const { statut, corps } = await lire(chef, '/api/administration/creneaux/999999/inscrits');
    expect(statut).toBe(422);
    expect(corps).toEqual({ erreur: 'demande_refusee', message: 'Ce créneau n’existe pas.' });
  });

  it.each(['abc', '12abc', '1e2', '0x10', '0', '99999999999999999999'])(
    'numéro « %s » : 400, sans appel au serveur d’outils',
    async (numero) => {
      let statut = 0;
      const appels = await appelsPendant(async () => {
        statut = (await chat.lire(chef, `/api/administration/creneaux/${numero}/inscrits`)).status;
      });
      expect(statut).toBe(400);
      expect(appels).toEqual([]);
    },
  );
});

describe('réservé au responsable', () => {
  /** Chaque route, et le chemin que la garde écrit au journal (sans « /api » ni la requête). */
  const ROUTES = [
    { chemin: SEMAINE, auJournal: '/administration/creneaux' },
    { chemin: '/api/administration/creneaux/1/inscrits', auJournal: '/administration/creneaux/1/inscrits' },
  ];

  it.each(ROUTES)('membre sur $chemin : 403, sans appel au serveur d’outils, et une ligne au journal', async ({ chemin, auJournal }) => {
    const lea = await chat.seConnecter('lea');
    let lu: { statut: number; corps: unknown } | undefined;
    const appels = await appelsPendant(async () => {
      lu = await lire(lea, chemin);
    });
    expect(lu).toEqual({
      statut: 403,
      corps: { erreur: 'reserve_au_responsable', message: 'Cette page est réservée au responsable.' },
    });
    expect(appels).toEqual([]);
    expect(await lignesDuJournal('refus_garde_fou')).toContainEqual({ garde: 'responsable', route: auJournal });
  });

  it.each(ROUTES)('sans session sur $chemin : 401, sans appel au serveur d’outils', async ({ chemin }) => {
    const appels = await appelsPendant(async () => {
      expect((await chat.lire(null, chemin)).status).toBe(401);
    });
    expect(appels).toEqual([]);
  });
});

describe('panne', () => {
  it('serveur d’outils coupé : 503 avec un texte écrit par le code, et une ligne au journal', async () => {
    chat.couperOutils(true);
    const { statut, corps } = await lire(chef, SEMAINE);
    expect(statut).toBe(503);
    expect(corps).toEqual({ erreur: 'service_indisponible', message: TEXTE_ADMINISTRATION_INDISPONIBLE });
    expect(await lignesDuJournal('erreur')).toContainEqual(
      expect.objectContaining({ etape: 'outil', origine: 'page', outil: 'lister_creneaux' }),
    );
  });
});
