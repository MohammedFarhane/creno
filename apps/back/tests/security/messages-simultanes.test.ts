/**
 * Tests de sécurité à 100 % : un seul message à la fois par membre (SPEC.md, « Gestion des erreurs et limites
 * d'exécution »). Un message qui arrive pendant que le bot répond encore est refusé, sans appel au modèle et sans
 * compter dans les 20 messages du jour. Le faux modèle est retenu à volonté, pour créer la simultanéité.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { creerJournal, figerHorloge, retablirHorloge } from '@creno/server-kit';
import { chatReponseSchema } from '@creno/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { lignesDuJournal, MAINTENANT_TEST } from '../../../tools-server/tests/donnees-de-test.js';
import { TEXTE_MESSAGE_EN_COURS } from '../../src/api/chat.js';
import { PHRASE_CONTACT } from '../../src/agent/contact.js';
import { TEXTES_LIMITE } from '../../src/guardrails/budget.js';
import { MODELE_INTERDIT } from '../back-de-test.js';
import { reserver } from '../bouton-de-test.js';
import { demarrerChat, type ChatDeTest } from '../chat-de-test.js';
import { demandeOutils, fauxModele, panne, reponseTexte, type Etape } from '../faux-modele.js';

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

/** Une étape du faux modèle qui attend le feu vert du test avant de répondre. */
function retenue(etape: Etape): { etape: Etape; liberer: () => void } {
  let liberer: () => void = () => undefined;
  const feuVert = new Promise<void>((resolve) => {
    liberer = resolve;
  });
  return {
    etape: async (demande) => {
      await feuVert;
      return etape(demande);
    },
    liberer,
  };
}

async function messagesRecus(membreId: number): Promise<number> {
  const { rows } = await chat.db.query<{ nombre: number }>(
    "SELECT count(*)::int AS nombre FROM journal WHERE membre_id = $1 AND type_evenement = 'message_recu'",
    [membreId],
  );
  return rows[0]?.nombre ?? 0;
}

describe('un seul message à la fois par membre', () => {
  it('deux propositions simultanées dans une conversation : la seconde reçoit 409, une seule action, aucune erreur 500', async () => {
    const cookie = await chat.seConnecter('lea');
    const premier = retenue(reponseTexte('Clique sur « Confirmer ».'));
    const modele = fauxModele([demandeOutils([reserver(await chat.creerCreneau())]), premier.etape]);
    chat.utiliserModele(modele);

    const enCours = chat.envoyer(cookie, { message: 'Réserve la séance de samedi' });
    await vi.waitFor(() => expect(modele.demandes).toHaveLength(2));
    const second = await chat.envoyer(cookie, { message: 'Réserve aussi celle de dimanche' });
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ erreur: 'message_en_cours', message: TEXTE_MESSAGE_EN_COURS });

    premier.liberer();
    const reponse = await enCours;
    expect(reponse.status).toBe(200);
    expect(chatReponseSchema.parse(await reponse.json()).actionEnAttente).not.toBeNull();
    expect(modele.demandes).toHaveLength(2);
    const { rows } = await chat.db.query("SELECT 1 FROM actions_en_attente WHERE conversation_id = $1 AND statut = 'en_attente'", [
      await chat.conversationDe(cookie),
    ]);
    expect(rows).toHaveLength(1);
  });

  it('deux onglets du même membre : le second message reçoit 409 ; il n’est pas compté et laisse une trace au journal', async () => {
    const onglet1 = await chat.seConnecter('tom');
    const onglet2 = await chat.seConnecter('tom');
    const premier = retenue(reponseTexte('Bonjour !'));
    const modele = fauxModele([premier.etape]);
    chat.utiliserModele(modele);
    const avant = await messagesRecus(chat.donnees.membres.tom);

    const enCours = chat.envoyer(onglet1, { message: 'Bonjour' });
    await vi.waitFor(() => expect(modele.demandes).toHaveLength(1));
    expect((await chat.envoyer(onglet2, { message: 'Tu es là ?' })).status).toBe(409);
    premier.liberer();
    expect((await enCours).status).toBe(200);

    expect(await messagesRecus(chat.donnees.membres.tom)).toBe(avant + 1);
    expect(await lignesDuJournal('refus_garde_fou')).toContainEqual({ garde: 'un_message_a_la_fois' });
  });

  it('à 19 messages, deux messages simultanés : un seul passe, le suivant est bloqué par la limite des 20', async () => {
    figerHorloge('2026-12-20T10:00:00+01:00');
    const cookie = await chat.seConnecter('zoe');
    const journal = creerJournal(chat.db, []);
    for (let i = 0; i < 19; i += 1) {
      await journal.ecrire({
        type: 'message_recu',
        conversationId: await chat.conversationDe(cookie),
        membreId: chat.donnees.membres.zoe,
        contenu: { texte: `message ${i + 1}` },
      });
    }
    const premier = retenue(reponseTexte('Voilà.'));
    const modele = fauxModele([premier.etape]);
    chat.utiliserModele(modele);

    const enCours = chat.envoyer(cookie, { message: '20e message' });
    await vi.waitFor(() => expect(modele.demandes).toHaveLength(1));
    expect((await chat.envoyer(cookie, { message: 'Le même, en même temps' })).status).toBe(409);
    premier.liberer();
    expect((await enCours).status).toBe(200);

    const suivant = await chat.envoyer(cookie, { message: '21e message' });
    expect(suivant.status).toBe(429);
    expect(((await suivant.json()) as { message: string }).message).toBe(`${TEXTES_LIMITE.messages_du_jour} ${PHRASE_CONTACT}`);
  });

  it('deux membres différents en même temps : aucun n’est bloqué', async () => {
    const pourLea = retenue(reponseTexte('Bonjour Léa !'));
    const modeleLea = fauxModele([pourLea.etape]);
    chat.utiliserModele(modeleLea);
    const enCours = chat.envoyer(await chat.seConnecter('lea'), { message: 'Bonjour' });
    await vi.waitFor(() => expect(modeleLea.demandes).toHaveLength(1));

    chat.utiliserModele(fauxModele([reponseTexte('Bonjour Tom !')]));
    expect((await chat.envoyer(await chat.seConnecter('tom'), { message: 'Bonjour' })).status).toBe(200);
    pourLea.liberer();
    expect((await enCours).status).toBe(200);
  });

  it('après Claude injoignable (503), le membre n’est pas bloqué : le message suivant passe', async () => {
    const cookie = await chat.seConnecter('lea');
    chat.utiliserModele(fauxModele([panne()]));
    expect((await chat.envoyer(cookie, { message: 'Bonjour' })).status).toBe(503);
    chat.utiliserModele(fauxModele([reponseTexte('Me revoilà.')]));
    expect((await chat.envoyer(cookie, { message: 'Tu es revenu ?' })).status).toBe(200);
  });

  it('après une erreur imprévue (500), le membre n’est pas bloqué non plus', async () => {
    const cookie = await chat.seConnecter('lea');
    // Une réponse sans `usage` fait échouer le calcul du coût : erreur imprévue, réponse 500.
    chat.utiliserModele({ envoyer: () => Promise.resolve({} as Anthropic.Message) });
    expect((await chat.envoyer(cookie, { message: 'Bonjour' })).status).toBe(500);
    chat.utiliserModele(fauxModele([reponseTexte('Me revoilà.')]));
    expect((await chat.envoyer(cookie, { message: 'Tu es revenu ?' })).status).toBe(200);
  });
});
