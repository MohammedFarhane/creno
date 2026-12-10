/**
 * Tests du bouton « Confirmer » en vrai HTTP : proposition dans le chat, action en attente, clic, écriture
 * par le vrai serveur d'outils, texte écrit par le code et historique. Faux modèle, base de test, horloge figée.
 * SPEC.md, « Validation humaine » et « Architecture », point 5.
 */
import { figerHorloge, retablirHorloge, type TypeEvenement } from '@creno/server-kit';
import { reserverResultatSchema } from '@creno/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAINTENANT_TEST } from '../../tools-server/tests/donnees-de-test.js';
import { TEXTES_CLIC } from '../src/confirmation/clic.js';
import { MODELE_INTERDIT } from './back-de-test.js';
import { cliquer, message, PHRASE_PROPOSITION, proposer, reservationsDe, reserver, statutDe } from './bouton-de-test.js';
import { demarrerChat, type ChatDeTest } from './chat-de-test.js';
import { demandeOutils, reponseTexte, resultatsOutils } from './faux-modele.js';

let chat: ChatDeTest;

beforeAll(async () => {
  chat = await demarrerChat();
});

beforeEach(() => {
  figerHorloge(MAINTENANT_TEST);
  chat.utiliserModele(MODELE_INTERDIT);
});

afterAll(async () => {
  retablirHorloge();
  await chat.fermer();
});

async function journalDe(cookie: string) {
  const { rows } = await chat.db.query<{ type_evenement: TypeEvenement; contenu: Record<string, unknown> }>(
    'SELECT type_evenement, contenu FROM journal WHERE conversation_id = $1 ORDER BY id',
    [await chat.conversationDe(cookie)],
  );
  return rows;
}

describe('proposition dans le chat', () => {
  it('`reserver` à blanc devient une action en attente : résumé du serveur d’outils, 10 minutes, rien d’écrit', async () => {
    const cookie = await chat.seConnecter('lea');
    const creneau = await chat.creerCreneau();
    const { corps, modele } = await message(chat, cookie, [demandeOutils([reserver(creneau)]), reponseTexte(PHRASE_PROPOSITION)]);

    const [resultat] = resultatsOutils(modele.demandes[1]);
    const verifie = reserverResultatSchema.parse(JSON.parse(resultat?.texte.split('\n')[1] ?? ''));
    expect(corps.actionEnAttente).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/) as string,
      resume: verifie.resume,
      avertissements: verifie.avertissements,
      expireA: '2026-12-12T09:10:00+01:00',
    });

    const { rows } = await chat.db.query<Record<string, unknown>>(
      'SELECT membre_id, conversation_id, outil, parametres, empreinte, statut FROM actions_en_attente WHERE id = $1',
      [corps.actionEnAttente?.id],
    );
    expect(rows[0]).toEqual({
      membre_id: String(chat.donnees.membres.lea),
      conversation_id: await chat.conversationDe(cookie),
      outil: 'reserver',
      parametres: { creneauId: creneau },
      empreinte: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
      statut: 'en_attente',
    });
    expect(await reservationsDe(chat, 'lea', creneau)).toEqual([]);
    expect((await journalDe(cookie)).at(-1)?.contenu).toEqual({ texte: PHRASE_PROPOSITION, actionId: corps.actionEnAttente?.id });
  });

  it('les avertissements du serveur d’outils accompagnent le bouton (séance dans moins de 24 h, en extérieur)', async () => {
    const cookie = await chat.seConnecter('lea');
    const action = await proposer(chat, cookie, chat.donnees.creneaux.murCeSoir);
    expect(action.avertissements.length).toBeGreaterThan(0);
    expect(action.avertissements.join(' ')).toContain('24');
  });

  it('une seconde proposition dans la conversation remplace la première', async () => {
    const cookie = await chat.seConnecter('zoe');
    const premiere = await proposer(chat, cookie, await chat.creerCreneau());
    const seconde = await proposer(chat, cookie, await chat.creerCreneau());
    expect(await statutDe(chat, premiere.id)).toBe('remplacee');
    expect(await statutDe(chat, seconde.id)).toBe('en_attente');
  });

  it('deux vérifications à blanc dans un même message : seule la dernière devient l’action', async () => {
    const cookie = await chat.seConnecter('zoe');
    const [a, b] = [await chat.creerCreneau(), await chat.creerCreneau()];
    const { corps } = await message(chat, cookie, [demandeOutils([reserver(a), reserver(b)]), reponseTexte('Laquelle ?')]);
    const { rows } = await chat.db.query<{ id: string; parametres: unknown }>(
      'SELECT id, parametres FROM actions_en_attente WHERE conversation_id = $1',
      [await chat.conversationDe(cookie)],
    );
    expect(rows).toEqual([{ id: corps.actionEnAttente?.id, parametres: { creneauId: b } }]);
  });

  it('une vérification refusée ne propose rien et laisse en place la proposition précédente', async () => {
    const cookie = await chat.seConnecter('tom');
    const precedente = await proposer(chat, cookie, await chat.creerCreneau());
    // Tom est débutant : la sortie en falaise demande le niveau intermédiaire.
    const { corps } = await message(chat, cookie, [
      demandeOutils([reserver(chat.donnees.creneaux.falaise)]),
      reponseTexte('Ce n’est pas possible.'),
    ]);
    expect(corps.actionEnAttente).toBeNull();
    expect(await statutDe(chat, precedente.id)).toBe('en_attente');
  });

  it('dans un même message, une vérification acceptée puis une refusée : l’acceptée reste proposée', async () => {
    const cookie = await chat.seConnecter('tom');
    const possible = await chat.creerCreneau();
    const { corps } = await message(chat, cookie, [
      demandeOutils([reserver(possible), reserver(chat.donnees.creneaux.falaise)]),
      reponseTexte('La falaise n’est pas possible, mais l’autre séance oui.'),
    ]);
    const { rows } = await chat.db.query<{ parametres: unknown }>('SELECT parametres FROM actions_en_attente WHERE id = $1', [
      corps.actionEnAttente?.id,
    ]);
    expect(rows).toEqual([{ parametres: { creneauId: possible } }]);
  });

  it('pas d’action si le modèle n’a pas pu finir sa réponse', async () => {
    const cookie = await chat.seConnecter('tom');
    const { corps } = await message(chat, cookie, [
      demandeOutils([reserver(await chat.creerCreneau())]),
      reponseTexte('', undefined, 'refusal'),
    ]);
    expect(corps.actionEnAttente).toBeNull();
    const { rows } = await chat.db.query('SELECT 1 FROM actions_en_attente WHERE conversation_id = $1', [await chat.conversationDe(cookie)]);
    expect(rows).toEqual([]);
  });
});

describe('clic sur « Confirmer »', () => {
  it('la réservation est écrite par le serveur d’outils, une seule fois, avec un texte écrit par le code', async () => {
    const cookie = await chat.seConnecter('lea');
    const creneau = await chat.creerCreneau();
    const action = await proposer(chat, cookie, creneau);
    const avant = chat.appelsOutils.length;

    const reponse = await cliquer(chat, cookie, action.id);
    expect(reponse.resultat).toBe('effectue');
    expect(reponse.texte).toMatch(/^Réservé : /);
    expect(reponse.texte).toContain('Séance n° ');

    const ecrites = await reservationsDe(chat, 'lea', creneau);
    expect(ecrites).toHaveLength(1);
    expect(ecrites[0]).toMatchObject({ origine: 'membre', reservee_a: new Date(MAINTENANT_TEST) });
    expect(await statutDe(chat, action.id)).toBe('confirmee');
    expect(chat.appelsOutils.slice(avant)).toEqual([
      {
        identite: { membreId: chat.donnees.membres.lea, profil: 'membre', origine: 'confirmation' },
        outil: 'reserver',
        parametres: { creneauId: creneau },
      },
    ]);

    const fin = (await journalDe(cookie)).slice(-3);
    expect(fin.map((ligne) => ligne.type_evenement)).toEqual(['appel_outil', 'clic_bouton', 'reponse_bot']);
    expect(fin[0]?.contenu).toMatchObject({ origine: 'confirmation', actionId: action.id, outil: 'reserver', erreur: false });
    expect(fin[1]?.contenu).toEqual({ actionId: action.id, decision: 'confirmer', resultat: 'effectue', raison: 'reservee' });
    expect(fin[2]?.contenu).toEqual({ texte: reponse.texte, origine: 'confirmation', actionId: action.id });
  });

  it('le responsable confirme pour lui-même : réservation écrite, même pour un cours de niveau professionnel', async () => {
    const cookie = await chat.seConnecter('chef');
    const action = await proposer(chat, cookie, chat.donnees.creneaux.pro);
    const reponse = await cliquer(chat, cookie, action.id);
    expect(reponse.resultat).toBe('effectue');
    expect(await reservationsDe(chat, 'chef', chat.donnees.creneaux.pro)).toHaveLength(1);
  });

  it('au message suivant, le résultat du clic revient au bot du côté de la personne, entre balises <clic_bouton>', async () => {
    const cookie = await chat.seConnecter('lea');
    const action = await proposer(chat, cookie, await chat.creerCreneau());
    const { texte } = await cliquer(chat, cookie, action.id);

    const { modele } = await message(chat, cookie, [reponseTexte('Avec plaisir !')], 'Merci !');
    const messages = modele.demandes[0]?.messages ?? [];
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
    // La proposition du bot reste telle qu'il l'a écrite : le bot ne croit pas avoir annoncé la réservation lui-même.
    expect(messages[3]?.content).toBe(PHRASE_PROPOSITION);
    expect(messages[4]?.content).toBe(
      `<clic_bouton>\n${texte}\n</clic_bouton>\n\n<message_utilisateur>\nMerci !\n</message_utilisateur>`,
    );
  });

  it('l’appel d’outil fait au clic n’est pas rejoué au bot comme s’il l’avait demandé', async () => {
    const cookie = await chat.seConnecter('lea');
    await cliquer(chat, cookie, (await proposer(chat, cookie, await chat.creerCreneau())).id);
    const { modele } = await message(chat, cookie, [reponseTexte('Avec plaisir !')], 'Merci !');
    const appels = (modele.demandes[0]?.messages ?? []).flatMap((m) =>
      Array.isArray(m.content) ? m.content.filter((bloc) => bloc.type === 'tool_use') : [],
    );
    expect(appels).toHaveLength(1);
  });
});

describe('clic sur « Annuler »', () => {
  it('au message suivant, le bot sait que rien n’a été fait', async () => {
    const cookie = await chat.seConnecter('tom');
    await cliquer(chat, cookie, (await proposer(chat, cookie, await chat.creerCreneau())).id, 'annuler');
    const { modele } = await message(chat, cookie, [reponseTexte('Pas de souci.')], 'Finalement non');
    expect(modele.demandes[0]?.messages.at(-1)?.content).toBe(
      `<clic_bouton>\n${TEXTES_CLIC.abandonnee}\n</clic_bouton>\n\n<message_utilisateur>\nFinalement non\n</message_utilisateur>`,
    );
  });

  it('rien n’est écrit ; un « Confirmer » ensuite est refusé', async () => {
    const cookie = await chat.seConnecter('tom');
    const creneau = await chat.creerCreneau();
    const action = await proposer(chat, cookie, creneau);
    const avant = chat.appelsOutils.length;

    expect(await cliquer(chat, cookie, action.id, 'annuler')).toEqual({ resultat: 'abandonne', texte: TEXTES_CLIC.abandonnee });
    expect(await statutDe(chat, action.id)).toBe('abandonnee');
    expect(await cliquer(chat, cookie, action.id)).toEqual({ resultat: 'refuse', texte: TEXTES_CLIC.dejaTraitee });
    expect(chat.appelsOutils.length).toBe(avant);
    expect(await reservationsDe(chat, 'tom', creneau)).toEqual([]);
  });

  it('une proposition remplacée ne peut plus être confirmée ; la nouvelle, si', async () => {
    const cookie = await chat.seConnecter('zoe');
    const [a, b] = [await chat.creerCreneau(), await chat.creerCreneau()];
    const premiere = await proposer(chat, cookie, a);
    const seconde = await proposer(chat, cookie, b);

    expect(await cliquer(chat, cookie, premiere.id)).toEqual({ resultat: 'refuse', texte: TEXTES_CLIC.remplacee });
    expect((await cliquer(chat, cookie, seconde.id)).resultat).toBe('effectue');
    expect(await reservationsDe(chat, 'zoe', a)).toEqual([]);
    expect(await reservationsDe(chat, 'zoe', b)).toHaveLength(1);
  });
});
