/**
 * Tests de `GET /api/mon-espace`, la page « Mes réservations » (sous-étape 2.6). Vrai serveur d'outils sur la base
 * de test, horloge figée, aucun appel au modèle. SPEC.md, « Sur les pages » (décisions du 14 décembre 2026).
 */
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import { monEspaceReponseSchema } from '@creno/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ajouterReservationDeTest, lignesDuJournal, MAINTENANT_TEST } from '../../tools-server/tests/donnees-de-test.js';
import { PHRASE_CONTACT } from '../src/agent/contact.js';
import { TEXTE_MON_ESPACE_INDISPONIBLE } from '../src/api/mon-espace.js';
import { MODELE_INTERDIT } from './back-de-test.js';
import { demarrerChat, type ChatDeTest } from './chat-de-test.js';

let chat: ChatDeTest;
/** Réservations préparées une fois : Léa sur la séance en cours et sur une séance à venir, Tom sur une autre. */
let reservations: { leaEnCours: number; leaAVenir: number; tom: number };

beforeAll(async () => {
  chat = await demarrerChat();
  chat.utiliserModele(MODELE_INTERDIT); // la page n'appelle jamais le modèle
  reservations = {
    leaEnCours: await ajouterReservationDeTest(chat.donnees.membres.lea, chat.donnees.creneaux.commence),
    leaAVenir: await ajouterReservationDeTest(chat.donnees.membres.lea, chat.donnees.creneaux.lointain),
    tom: await ajouterReservationDeTest(chat.donnees.membres.tom, chat.donnees.creneaux.falaise),
  };
});

beforeEach(() => {
  figerHorloge(MAINTENANT_TEST);
  chat.couperOutils(false);
});

afterAll(async () => {
  retablirHorloge();
  await chat.fermer();
});

/** Lit la page pour cette personne et vérifie la forme de la réponse. */
async function monEspace(qui: 'lea' | 'tom' | 'chef', chemin = '/api/mon-espace') {
  const reponse = await chat.lire(await chat.seConnecter(qui), chemin);
  expect(reponse.status).toBe(200);
  return monEspaceReponseSchema.parse(await reponse.json());
}

describe('la personne voit ses réservations, et seulement les siennes', () => {
  it('Léa : la séance en cours, puis celle à venir ; l’appel part à son nom, avec l’origine « page », sans paramètre', async () => {
    const avant = chat.appelsOutils.length;
    const { reservations: vues } = await monEspace('lea');
    expect(vues.map((reservation) => reservation.id)).toEqual([reservations.leaEnCours, reservations.leaAVenir]);
    expect(chat.appelsOutils.slice(avant)).toEqual([
      {
        identite: { membreId: chat.donnees.membres.lea, profil: 'membre', origine: 'page' },
        outil: 'mes_reservations',
        parametres: {},
      },
    ]);
  });

  it('un membre visé glissé dans l’adresse est ignoré : Léa ne voit jamais les réservations de Tom', async () => {
    const avant = chat.appelsOutils.length;
    const { reservations: vues } = await monEspace('lea', `/api/mon-espace?membreViseId=${chat.donnees.membres.tom}`);
    expect(vues.map((reservation) => reservation.id)).not.toContain(reservations.tom);
    expect(chat.appelsOutils.slice(avant).map((appel) => appel.parametres)).toEqual([{}]);
  });

  it('le responsable voit ses propres réservations, pas celles des membres', async () => {
    expect((await monEspace('chef')).reservations).toEqual([]);
  });

  it('séance terminée : elle disparaît de la page', async () => {
    figerHorloge('2026-12-12T10:00:00+01:00');
    const { reservations: vues } = await monEspace('lea');
    expect(vues.map((reservation) => reservation.id)).toEqual([reservations.leaAVenir]);
  });
});

describe('refus et pannes', () => {
  it('sans session : 401, aucun appel au serveur d’outils', async () => {
    const avant = chat.appelsOutils.length;
    const reponse = await chat.lire(null, '/api/mon-espace');
    expect(reponse.status).toBe(401);
    expect(chat.appelsOutils.length).toBe(avant);
  });

  it('serveur d’outils en panne : 503 avec un texte écrit par le code, et une ligne au journal', async () => {
    chat.couperOutils(true);
    const reponse = await chat.lire(await chat.seConnecter('lea'), '/api/mon-espace');
    expect(reponse.status).toBe(503);
    expect(await reponse.json()).toEqual({
      erreur: 'service_indisponible',
      message: `${TEXTE_MON_ESPACE_INDISPONIBLE} ${PHRASE_CONTACT}`,
    });
    expect(await lignesDuJournal('erreur')).toContainEqual(
      expect.objectContaining({ etape: 'outil', origine: 'page', outil: 'mes_reservations' }),
    );
  });
});
