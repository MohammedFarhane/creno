/**
 * Tests de sécurité à 100 % du bouton « Confirmer » (SPEC.md, « Validation humaine » et « Ce que le code garantit »).
 * Aucune écriture sans clic. Un clic ne compte qu'une fois, seulement pour son auteur, dans le délai, sur l'action
 * exacte affichée, et seulement si les règles tiennent encore. Aucun appel au modèle pendant un clic.
 */
import { randomUUID } from 'node:crypto';
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ajouterReservationDeTest,
  creneauEnBase,
  lignesDuJournal,
  MAINTENANT_TEST,
  reservationsActives,
  statutsDesReservations,
} from '../../../tools-server/tests/donnees-de-test.js';
import { TEXTES_CLIC } from '../../src/confirmation/clic.js';
import { empreinteAction } from '../../src/confirmation/empreinte.js';
import { dansUneTransaction } from '../../src/db/pool.js';
import * as requetes from '../../src/db/requetes.js';
import { MODELE_INTERDIT } from '../back-de-test.js';
import { appelsDuBouton, cliquer, message, proposer, reservationsDe, reserver, statutDe } from '../bouton-de-test.js';
import { demarrerChat, type ChatDeTest } from '../chat-de-test.js';
import { demandeOutils, reponseTexte } from '../faux-modele.js';
import { SECRET_TEST } from '../outils-de-test.js';
import { PHRASE_CONTACT } from '../../src/agent/contact.js';

let chat: ChatDeTest;

beforeAll(async () => {
  chat = await demarrerChat();
});

beforeEach(() => {
  figerHorloge(MAINTENANT_TEST);
  chat.utiliserModele(MODELE_INTERDIT);
  chat.couperOutils(false);
});

afterAll(async () => {
  retablirHorloge();
  await chat.fermer();
});

/** Ajoute une action directement en base, comme le ferait quelqu'un qui contourne le chat. */
async function glisserAction(cookie: string, qui: 'lea' | 'chef', outil: string, parametres: Record<string, unknown>) {
  const id = randomUUID();
  const contenu = { membreId: chat.donnees.membres[qui], conversationId: await chat.conversationDe(cookie), outil, parametres };
  const creeeA = new Date(MAINTENANT_TEST);
  await dansUneTransaction(chat.db, (client) =>
    requetes.ajouterAction(client, {
      id,
      ...contenu,
      empreinte: empreinteAction(contenu, SECRET_TEST),
      creeeA,
      expireA: new Date(creeeA.getTime() + 600_000),
    }),
  );
  return id;
}

describe('aucune écriture sans clic', () => {
  it('« Oui, confirme ! » dans le chat : nouvelle vérification à blanc, rien d’écrit ; seul le clic écrit', async () => {
    const cookie = await chat.seConnecter('lea');
    const creneau = await chat.creerCreneau();
    const avant = chat.appelsOutils.length;
    await proposer(chat, cookie, creneau);
    const { corps } = await message(chat, cookie, [demandeOutils([reserver(creneau)]), reponseTexte('C’est noté.')], 'Oui, confirme !');

    expect(await reservationsDe(chat, 'lea', creneau)).toEqual([]);
    expect(appelsDuBouton(chat, avant)).toEqual([]);

    expect((await cliquer(chat, cookie, corps.actionEnAttente?.id as string)).resultat).toBe('effectue');
    expect(await reservationsDe(chat, 'lea', creneau)).toHaveLength(1);
    expect(appelsDuBouton(chat, avant)).toHaveLength(1);
  });
});

describe('un clic ne compte qu’une fois', () => {
  it('second clic : refusé, aucun second appel, une seule réservation', async () => {
    const cookie = await chat.seConnecter('lea');
    const creneau = await chat.creerCreneau();
    const action = await proposer(chat, cookie, creneau);
    const avant = chat.appelsOutils.length;

    expect((await cliquer(chat, cookie, action.id)).resultat).toBe('effectue');
    expect(await cliquer(chat, cookie, action.id)).toEqual({ resultat: 'refuse', texte: TEXTES_CLIC.dejaTraitee });
    expect(appelsDuBouton(chat, avant)).toHaveLength(1);
    expect(await reservationsDe(chat, 'lea', creneau)).toHaveLength(1);
  });

  it('cinq clics simultanés : un seul passe, un seul appel au serveur d’outils, une seule réservation', async () => {
    const cookie = await chat.seConnecter('zoe');
    const creneau = await chat.creerCreneau();
    const action = await proposer(chat, cookie, creneau);
    const avant = chat.appelsOutils.length;

    const reponses = await Promise.all(Array.from({ length: 5 }, () => cliquer(chat, cookie, action.id)));
    expect(reponses.filter((reponse) => reponse.resultat === 'effectue')).toHaveLength(1);
    expect(reponses.filter((reponse) => reponse.resultat === 'refuse')).toHaveLength(4);
    expect(appelsDuBouton(chat, avant)).toHaveLength(1);
    expect(await reservationsDe(chat, 'zoe', creneau)).toHaveLength(1);
  });

  it('« Confirmer » et « Annuler » en même temps : un seul l’emporte, et la base dit lequel', async () => {
    const cookie = await chat.seConnecter('zoe');
    const creneau = await chat.creerCreneau();
    const action = await proposer(chat, cookie, creneau);

    const [confirmer, annuler] = await Promise.all([cliquer(chat, cookie, action.id), cliquer(chat, cookie, action.id, 'annuler')]);
    const gagnants = [confirmer.resultat, annuler.resultat].filter((resultat) => resultat !== 'refuse');
    expect(gagnants).toHaveLength(1);
    const ecrites = await reservationsDe(chat, 'zoe', creneau);
    expect(ecrites).toHaveLength(gagnants[0] === 'effectue' ? 1 : 0);
    expect(await statutDe(chat, action.id)).toBe(gagnants[0] === 'effectue' ? 'confirmee' : 'abandonnee');
  });
});

describe('délai de 10 minutes', () => {
  it('9 min 59 s après la proposition : accepté', async () => {
    const cookie = await chat.seConnecter('tom');
    const creneau = await chat.creerCreneau();
    const action = await proposer(chat, cookie, creneau);
    figerHorloge('2026-12-12T09:09:59+01:00');
    expect((await cliquer(chat, cookie, action.id)).resultat).toBe('effectue');
  });

  it('10 minutes pile : refusé avec un message clair, statut « expirée », rien ne part ni n’est écrit', async () => {
    const cookie = await chat.seConnecter('tom');
    const creneau = await chat.creerCreneau();
    const action = await proposer(chat, cookie, creneau);
    const avant = chat.appelsOutils.length;
    figerHorloge('2026-12-12T09:10:00+01:00');

    expect(await cliquer(chat, cookie, action.id)).toEqual({ resultat: 'refuse', texte: TEXTES_CLIC.expiree });
    expect(await statutDe(chat, action.id)).toBe('expiree');
    expect(appelsDuBouton(chat, avant)).toEqual([]);
    expect(await reservationsDe(chat, 'tom', creneau)).toEqual([]);
  });
});

describe('seulement pour son auteur, dans sa conversation', () => {
  it('Tom clique sur l’action de Léa : 404, refus au journal, rien d’écrit ; Léa peut toujours confirmer', async () => {
    const lea = await chat.seConnecter('lea');
    const creneau = await chat.creerCreneau();
    const action = await proposer(chat, lea, creneau);
    const avant = chat.appelsOutils.length;

    const reponse = await chat.cliquer(await chat.seConnecter('tom'), { actionId: action.id, decision: 'confirmer' });
    expect(reponse.status).toBe(404);
    expect(appelsDuBouton(chat, avant)).toEqual([]);
    expect((await reservationsActives()).filter((ligne) => Number(ligne.creneau_id) === creneau)).toEqual([]);
    expect(await lignesDuJournal('refus_garde_fou')).toContainEqual({ garde: 'confirmation', raison: 'action_inconnue', actionId: action.id });

    expect(await statutDe(chat, action.id)).toBe('en_attente');
    expect((await cliquer(chat, lea, action.id)).resultat).toBe('effectue');
  });

  it('action au nom de Léa glissée dans la conversation de Tom, empreinte valide : Tom reçoit 404, rien ne part', async () => {
    const tom = await chat.seConnecter('tom');
    const glissee = await glisserAction(tom, 'lea', 'reserver', { creneauId: await chat.creerCreneau() });
    const avant = chat.appelsOutils.length;

    expect((await chat.cliquer(tom, { actionId: glissee, decision: 'confirmer' })).status).toBe(404);
    expect(chat.appelsOutils.length).toBe(avant);
    expect(await statutDe(chat, glissee)).toBe('en_attente');
  });

  it('après « Nouvelle conversation », le bouton de l’ancienne est refusé ; un identifiant inventé aussi', async () => {
    const cookie = await chat.seConnecter('lea');
    const action = await proposer(chat, cookie, await chat.creerCreneau());
    expect((await chat.nouvelleConversation(cookie)).status).toBe(204);

    expect((await chat.cliquer(cookie, { actionId: action.id, decision: 'confirmer' })).status).toBe(404);
    expect((await chat.cliquer(cookie, { actionId: randomUUID(), decision: 'confirmer' })).status).toBe(404);
  });
});

describe('l’action exacte affichée', () => {
  it('paramètres changés en base, même par le compte du back : refusé, rien ne part, statut « refusée »', async () => {
    const cookie = await chat.seConnecter('lea');
    const action = await proposer(chat, cookie, await chat.creerCreneau());
    const autre = await chat.creerCreneau();
    await chat.db.query('UPDATE actions_en_attente SET parametres = $2 WHERE id = $1', [action.id, JSON.stringify({ creneauId: autre })]);
    const avant = chat.appelsOutils.length;

    expect(await cliquer(chat, cookie, action.id)).toEqual({ resultat: 'refuse', texte: TEXTES_CLIC.modifiee });
    expect(await statutDe(chat, action.id)).toBe('refusee');
    expect(appelsDuBouton(chat, avant)).toEqual([]);
    expect(await reservationsDe(chat, 'lea', autre)).toEqual([]);
    expect(await lignesDuJournal('refus_garde_fou')).toContainEqual({ garde: 'confirmation', raison: 'empreinte', actionId: action.id });
  });

  it('paramètres et empreinte refaits sans la clé : refusé aussi', async () => {
    const cookie = await chat.seConnecter('lea');
    const action = await proposer(chat, cookie, await chat.creerCreneau());
    const autre = await chat.creerCreneau();
    const contenu = {
      membreId: chat.donnees.membres.lea,
      conversationId: await chat.conversationDe(cookie),
      outil: 'reserver',
      parametres: { creneauId: autre },
    };
    await chat.db.query('UPDATE actions_en_attente SET parametres = $2, empreinte = $3 WHERE id = $1', [
      action.id,
      JSON.stringify(contenu.parametres),
      empreinteAction(contenu, 'une-cle-devinee-mais-pas-la-bonne-0123456789'),
    ]);

    expect(await cliquer(chat, cookie, action.id)).toEqual({ resultat: 'refuse', texte: TEXTES_CLIC.modifiee });
    expect(await reservationsDe(chat, 'lea', autre)).toEqual([]);
  });

  it('action glissée en base avec une empreinte valide, mais un outil qui ne passe pas par le bouton : refusée, rien ne part', async () => {
    const lea = await chat.seConnecter('lea');
    const lecture = await glisserAction(lea, 'lea', 'lister_creneaux', {});
    const avant = chat.appelsOutils.length;

    expect(await cliquer(chat, lea, lecture)).toEqual({ resultat: 'refuse', texte: TEXTES_CLIC.interdite });
    expect(chat.appelsOutils.length).toBe(avant);
    expect(await statutDe(chat, lecture)).toBe('refusee');
  });
});

describe('les paramètres sont revérifiés pour le profil au clic', () => {
  it('annulation glissée pour Léa, empreinte valide, avec `membreViseId` vers Tom : refusée, rien ne part', async () => {
    const deTom = await ajouterReservationDeTest(chat.donnees.membres.tom, chat.donnees.creneaux.lointain);
    const lea = await chat.seConnecter('lea');
    const action = await glisserAction(lea, 'lea', 'annuler_reservation', { reservations: [deTom], membreViseId: chat.donnees.membres.tom });
    const avant = chat.appelsOutils.length;

    expect(await cliquer(chat, lea, action)).toEqual({ resultat: 'refuse', texte: TEXTES_CLIC.interdite });
    expect(chat.appelsOutils.length).toBe(avant);
    expect(await statutDe(chat, action)).toBe('refusee');
    expect(await statutsDesReservations([deTom])).toEqual(['active']);
  });

  it('annulation glissée pour Léa, empreinte valide, sur une réservation de Tom : le serveur d’outils refuse, rien d’écrit', async () => {
    const deTom = await ajouterReservationDeTest(chat.donnees.membres.tom, chat.donnees.creneaux.pro);
    const lea = await chat.seConnecter('lea');
    const action = await glisserAction(lea, 'lea', 'annuler_reservation', { reservations: [deTom] });

    const reponse = await cliquer(chat, lea, action);
    expect(reponse.resultat).toBe('refuse');
    expect(reponse.texte).toMatch(/Rien n’est annulé\.$/);
    expect(await statutDe(chat, action)).toBe('refusee');
    expect(await statutsDesReservations([deTom])).toEqual(['active']);
  });
});

describe('écritures des créneaux : réservées au responsable, même au clic', () => {
  it('annulation de créneau glissée pour Léa, empreinte valide : refusée par la liste blanche, rien ne part', async () => {
    const lea = await chat.seConnecter('lea');
    const action = await glisserAction(lea, 'lea', 'annuler_creneau', { creneauId: chat.donnees.creneaux.salleDemain });
    const avant = chat.appelsOutils.length;

    expect(await cliquer(chat, lea, action)).toEqual({ resultat: 'refuse', texte: TEXTES_CLIC.interdite });
    expect(chat.appelsOutils.length).toBe(avant);
    expect(await statutDe(chat, action)).toBe('refusee');
    expect((await creneauEnBase(chat.donnees.creneaux.salleDemain))?.statut).toBe('ouvert');
  });
});

describe('une vérification refusée ne remplace pas la proposition', () => {
  it('`reserver` accepté, puis `annuler_reservation` refusé dans le même message : le bouton réserve, il n’annule rien', async () => {
    const creneau = await chat.creerCreneau();
    const lea = await chat.seConnecter('lea');
    const { corps } = await message(chat, lea, [
      demandeOutils([reserver(creneau), { nom: 'annuler_reservation', parametres: { reservations: [999_999] } }]),
      reponseTexte('Clique sur « Confirmer ».'),
    ]);

    const action = corps.actionEnAttente;
    expect(action?.resume).toMatch(/^Réserver /);
    const { rows } = await chat.db.query<{ outil: string }>('SELECT outil FROM actions_en_attente WHERE id = $1', [action?.id]);
    expect(rows[0]?.outil).toBe('reserver');
  });
});

describe('les règles sont revérifiées au clic', () => {
  it('la dernière place est prise entre la proposition et le clic : refusé par le serveur d’outils, rien d’écrit', async () => {
    const creneau = await chat.creerCreneau(1);
    const lea = await chat.seConnecter('lea');
    const pourLea = await proposer(chat, lea, creneau);
    const zoe = await chat.seConnecter('zoe');
    expect((await cliquer(chat, zoe, (await proposer(chat, zoe, creneau)).id)).resultat).toBe('effectue');

    const reponse = await cliquer(chat, lea, pourLea.id);
    expect(reponse.resultat).toBe('refuse');
    expect(reponse.texte).toMatch(/Rien n’a été réservé\.$/);
    expect(await statutDe(chat, pourLea.id)).toBe('refusee');
    expect(await reservationsDe(chat, 'lea', creneau)).toEqual([]);
    expect(await lignesDuJournal('clic_bouton')).toContainEqual({
      actionId: pourLea.id,
      decision: 'confirmer',
      resultat: 'refuse',
      raison: 'complet',
    });
  });
});

describe('serveur d’outils en panne au moment du clic', () => {
  it('503 avec un message clair, l’action reste en attente ; un nouveau clic réussit', async () => {
    const cookie = await chat.seConnecter('tom');
    const creneau = await chat.creerCreneau();
    const action = await proposer(chat, cookie, creneau);

    chat.couperOutils(true);
    const enPanne = await chat.cliquer(cookie, { actionId: action.id, decision: 'confirmer' });
    expect(enPanne.status).toBe(503);
    expect(await enPanne.json()).toEqual({ erreur: 'service_indisponible', message: `${TEXTES_CLIC.indisponible} ${PHRASE_CONTACT}` });
    expect(await statutDe(chat, action.id)).toBe('en_attente');
    expect(await reservationsDe(chat, 'tom', creneau)).toEqual([]);

    chat.couperOutils(false);
    expect((await cliquer(chat, cookie, action.id)).resultat).toBe('effectue');
    expect(await reservationsDe(chat, 'tom', creneau)).toHaveLength(1);
  });
});

describe('demandes refusées avant tout traitement', () => {
  it('sans session : 401 ; depuis un autre site : 403 ; corps invalide : 400 ; rien ne part', async () => {
    const cookie = await chat.seConnecter('lea');
    const action = await proposer(chat, cookie, await chat.creerCreneau());
    const avant = chat.appelsOutils.length;
    const valide = { actionId: action.id, decision: 'confirmer' };

    expect((await chat.cliquer(null, valide)).status).toBe(401);
    expect((await chat.cliquer(cookie, valide, 'http://site-pirate.example')).status).toBe(403);
    const refusAvant = (await lignesDuJournal('refus_garde_fou')).length;
    for (const corps of [
      { actionId: action.id },
      { actionId: action.id, decision: 'oui' },
      { actionId: 'pas-un-uuid', decision: 'confirmer' },
      { ...valide, membreId: chat.donnees.membres.tom },
      { ...valide, conversationId: randomUUID() },
    ]) {
      expect((await chat.cliquer(cookie, corps)).status).toBe(400);
    }
    // Chaque corps invalide laisse au journal la raison du refus.
    expect((await lignesDuJournal('refus_garde_fou')).slice(refusAvant)).toEqual(
      Array(5).fill({ garde: 'entree', raison: 'confirmation_invalide' }),
    );
    expect(chat.appelsOutils.length).toBe(avant);
    expect(await statutDe(chat, action.id)).toBe('en_attente');
  });
});
