/**
 * Tests du chat en vrai HTTP : faux modèle, vrai serveur d'outils, base de test, horloge figée.
 * Réponses, cartes, historique, panne du modèle et limites d'exécution.
 * SPEC.md, « Architecture », « Tables techniques » (Conversation) et « Gestion des erreurs et limites d'exécution ».
 */
import { creerJournal, figerHorloge, retablirHorloge, type TypeEvenement } from '@creno/server-kit';
import { chatReponseSchema, type ChatReponse } from '@creno/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAINTENANT_TEST } from '../../tools-server/tests/donnees-de-test.js';
import { PHRASE_CONTACT } from '../src/agent/contact.js';
import { TEXTE_INDISPONIBLE, TEXTE_REPONSE_IMPOSSIBLE } from '../src/agent/orchestrator.js';
import { TELEPHONE_RESPONSABLE } from '../src/config/settings.js';
import { TEXTES_LIMITE } from '../src/guardrails/budget.js';
import { MODELE_INTERDIT } from './back-de-test.js';
import { demarrerChat, type ChatDeTest } from './chat-de-test.js';
import { demandeOutils, fauxModele, panne, reponseTexte, resultatsOutils } from './faux-modele.js';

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

async function reponseDu(cookie: string, message: string): Promise<ChatReponse> {
  const reponse = await chat.envoyer(cookie, { message });
  expect(reponse.status).toBe(200);
  return chatReponseSchema.parse(await reponse.json());
}

/** Lignes du journal d'une conversation, dans l'ordre d'écriture. */
async function journalDe(conversationId: string) {
  const { rows } = await chat.db.query<{
    type_evenement: TypeEvenement;
    contenu: Record<string, unknown>;
    modele: string | null;
    tokens_entree: number | null;
    tokens_sortie: number | null;
    cout_dollars: string | null;
  }>('SELECT type_evenement, contenu, modele, tokens_entree, tokens_sortie, cout_dollars FROM journal WHERE conversation_id = $1 ORDER BY id', [
    conversationId,
  ]);
  return rows;
}

/** Ajoute des lignes au journal à l'heure de l'horloge, comme si des messages avaient déjà eu lieu. */
async function simulerJournal(
  qui: 'lea' | 'tom' | 'zoe' | 'chef',
  conversationId: string,
  lignes: Array<{ type: TypeEvenement; contenu?: unknown; coutDollars?: number }>,
) {
  const journal = creerJournal(chat.db, []);
  for (const ligne of lignes) {
    await journal.ecrire({
      type: ligne.type,
      conversationId,
      membreId: chat.donnees.membres[qui],
      contenu: ligne.contenu ?? { texte: 'message simulé' },
      coutDollars: ligne.coutDollars ?? null,
    });
  }
}

const messagesSimules = (nombre: number) => Array.from({ length: nombre }, () => ({ type: 'message_recu' as const }));

describe('réponse du bot', () => {
  it('texte du bot, sans carte ni action ; journal : message, appel au modèle avec tokens et coût, réponse', async () => {
    const cookie = await chat.seConnecter('lea');
    chat.utiliserModele(fauxModele([reponseTexte('Salut Léa ! Que puis-je faire pour toi ?')]));

    expect(await reponseDu(cookie, 'Bonjour')).toEqual({
      texte: 'Salut Léa ! Que puis-je faire pour toi ?',
      creneaux: [],
      reservations: null,
      actionEnAttente: null,
    });

    const lignes = await journalDe(await chat.conversationDe(cookie));
    expect(lignes.map((ligne) => ligne.type_evenement)).toEqual(['message_recu', 'appel_modele', 'reponse_bot']);
    expect(lignes[0]?.contenu).toEqual({ texte: 'Bonjour' });
    expect(lignes[1]).toMatchObject({ modele: 'claude-haiku-5-5', tokens_entree: 1000, tokens_sortie: 100, cout_dollars: '0.000150' });
    expect(lignes[2]?.contenu).toEqual({ texte: 'Salut Léa ! Que puis-je faire pour toi ?' });
  });

  it('le modèle reçoit les consignes du jour, la personne et les outils de son profil', async () => {
    const modele = fauxModele([reponseTexte('Bonjour !')]);
    chat.utiliserModele(modele);
    await reponseDu(await chat.seConnecter('lea'), 'Bonjour');
    expect(modele.demandes[0]?.system).toContain('samedi 12 décembre 2026');
    expect(modele.demandes[0]?.system).toContain('Léa');
    const outils = ['lister_creneaux', 'reserver', 'mes_reservations', 'annuler_reservation', 'modifier_reservation'];
    expect(modele.demandes[0]?.tools.map((outil) => outil.name)).toEqual(outils);
    expect(JSON.stringify(modele.demandes[0]?.tools)).not.toContain('membreViseId');

    const pourLeResponsable = fauxModele([reponseTexte('Bonjour !')]);
    chat.utiliserModele(pourLeResponsable);
    await reponseDu(await chat.seConnecter('chef'), 'Bonjour');
    expect(pourLeResponsable.demandes[0]?.tools.map((outil) => outil.name)).toEqual([
      ...outils,
      'lister_lieux',
      'liste_membres',
      'liste_inscrits',
      'ajouter_creneau',
      'modifier_creneau',
      'annuler_creneau',
    ]);
    expect(JSON.stringify(pourLeResponsable.demandes[0]?.tools)).toContain('membreViseId');
  });

  it('les cartes viennent du serveur d’outils, jamais du texte du modèle', async () => {
    const cookie = await chat.seConnecter('lea');
    const modele = fauxModele([
      demandeOutils([{ nom: 'lister_creneaux', parametres: { du: '2026-12-13', au: '2026-12-13' } }]),
      reponseTexte('Il reste 99 places partout !'),
    ]);
    chat.utiliserModele(modele);

    const reponse = await reponseDu(cookie, 'Qu’est-ce qu’il y a demain ?');
    const { salleDemain, chevauche, touche } = chat.donnees.creneaux;
    expect(reponse.texte).toBe('Il reste 99 places partout !');
    expect(reponse.creneaux.map((creneau) => creneau.id).sort()).toEqual([salleDemain, chevauche, touche].sort());
    expect(reponse.creneaux.every((creneau) => creneau.placesRestantes === 8)).toBe(true);
  });

  it('le résultat d’outil revient au modèle entre balises, après sa demande renvoyée intacte (réflexion comprise)', async () => {
    const cookie = await chat.seConnecter('lea');
    const modele = fauxModele([demandeOutils([{ nom: 'lister_creneaux', parametres: {} }]), reponseTexte('Voilà.')]);
    chat.utiliserModele(modele);
    await reponseDu(cookie, 'Les créneaux ?');

    const demandeSuivante = modele.demandes[1];
    const demandeDuModele = demandeSuivante?.messages.at(-2);
    expect(demandeDuModele?.role).toBe('assistant');
    expect((demandeDuModele?.content as Array<{ type: string }>).map((bloc) => bloc.type)).toEqual(['thinking', 'tool_use']);
    const [resultat] = resultatsOutils(demandeSuivante);
    expect(resultat?.texte.startsWith('<resultat_outil nom="lister_creneaux">\n')).toBe(true);
    expect(resultat?.texte.endsWith('\n</resultat_outil>')).toBe(true);
  });
});

describe('historique de la conversation', () => {
  it('le message suivant contient le précédent, l’appel d’outil et la réponse ; une nouvelle conversation repart de zéro', async () => {
    const cookie = await chat.seConnecter('lea');
    chat.utiliserModele(
      fauxModele([demandeOutils([{ nom: 'lister_creneaux', parametres: {} }]), reponseTexte('Huit séances cette semaine.')]),
    );
    await reponseDu(cookie, 'Quels créneaux cette semaine ?');

    const suite = fauxModele([reponseTexte('La sortie à Freÿr est lundi.')]);
    chat.utiliserModele(suite);
    await reponseDu(cookie, 'Et en falaise ?');
    const messages = suite.demandes[0]?.messages ?? [];
    expect(messages.map((message) => message.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
    expect(messages[0]?.content).toBe('<message_utilisateur>\nQuels créneaux cette semaine ?\n</message_utilisateur>');
    expect(messages[1]?.content).toEqual([expect.objectContaining({ type: 'tool_use', name: 'lister_creneaux' })]);
    expect(messages[3]?.content).toBe('Huit séances cette semaine.');
    expect(messages[4]?.content).toBe('<message_utilisateur>\nEt en falaise ?\n</message_utilisateur>');

    const autre = fauxModele([reponseTexte('Bonjour !')]);
    chat.utiliserModele(autre);
    await reponseDu(await chat.seConnecter('lea'), 'Bonjour');
    expect(autre.demandes[0]?.messages).toHaveLength(1);
  });

  it('après un arrêt au milieu des outils, l’historique suivant alterne bien les côtés (un tour après l’autre)', async () => {
    figerHorloge('2026-12-18T10:00:00+01:00');
    const cookie = await chat.seConnecter('tom');
    const lister = { nom: 'lister_creneaux', parametres: {} };
    chat.utiliserModele(fauxModele([demandeOutils(Array.from({ length: 9 }, () => lister))]));
    expect((await chat.envoyer(cookie, { message: 'Cherche partout' })).status).toBe(429);

    const suite = fauxModele([reponseTexte('Reprenons.')]);
    chat.utiliserModele(suite);
    await reponseDu(cookie, 'On reprend ?');
    const roles = (suite.demandes[0]?.messages ?? []).map((message) => message.role);
    expect(roles.every((role, i) => i === 0 || role !== roles[i - 1])).toBe(true);
    expect(roles.at(-1)).toBe('user');
  });

  it('seuls les 20 derniers messages repartent, et l’historique commence par un message reçu', async () => {
    figerHorloge('2026-12-19T10:00:00+01:00');
    const cookie = await chat.seConnecter('zoe');
    const conversation = await chat.conversationDe(cookie);
    const anciens = Array.from({ length: 15 }, (_, i) => [
      { type: 'message_recu' as const, contenu: { texte: `message ${i + 1}` } },
      { type: 'reponse_bot' as const, contenu: { texte: `réponse ${i + 1}` } },
    ]).flat();
    await simulerJournal('zoe', conversation, anciens);

    const modele = fauxModele([reponseTexte('Bonjour !')]);
    chat.utiliserModele(modele);
    await reponseDu(cookie, 'message 16');
    const messages = modele.demandes[0]?.messages ?? [];
    // 31 messages : les 20 derniers commencent par « réponse 6 », écartée pour commencer par « message 7 ».
    expect(messages).toHaveLength(19);
    expect(messages[0]?.content).toBe('<message_utilisateur>\nmessage 7\n</message_utilisateur>');
    expect(messages.at(-1)?.content).toBe('<message_utilisateur>\nmessage 16\n</message_utilisateur>');
  });
});

describe('panne ou réponse inutilisable du modèle', () => {
  it('Claude injoignable : 503, message clair avec le contact, erreur au journal, aucune réponse inventée', async () => {
    const cookie = await chat.seConnecter('lea');
    chat.utiliserModele(fauxModele([panne()]));
    const reponse = await chat.envoyer(cookie, { message: 'Bonjour' });
    expect(reponse.status).toBe(503);
    const corps = (await reponse.json()) as { erreur: string; message: string };
    expect(corps).toEqual({ erreur: 'bot_indisponible', message: `${TEXTE_INDISPONIBLE} ${PHRASE_CONTACT}` });
    expect(corps.message).toContain(TELEPHONE_RESPONSABLE);

    const types = (await journalDe(await chat.conversationDe(cookie))).map((ligne) => ligne.type_evenement);
    expect(types).toEqual(['message_recu', 'erreur']);
  });

  it('Claude injoignable pour le responsable : le même message, sans numéro, car il est lui-même le contact', async () => {
    const cookie = await chat.seConnecter('chef');
    chat.utiliserModele(fauxModele([panne()]));
    const reponse = await chat.envoyer(cookie, { message: 'Bonjour' });
    expect(reponse.status).toBe(503);
    const corps = (await reponse.json()) as { message: string };
    expect(corps.message).toBe(TEXTE_INDISPONIBLE);
    expect(corps.message).not.toContain(TELEPHONE_RESPONSABLE);
  });

  it('refus de sécurité, réponse coupée ou vide : texte fixe écrit par le code', async () => {
    for (const etape of [
      reponseTexte('', undefined, 'refusal'),
      reponseTexte('Je commence à répon', undefined, 'max_tokens'),
      reponseTexte('   '),
    ]) {
      chat.utiliserModele(fauxModele([etape]));
      expect((await reponseDu(await chat.seConnecter('lea'), 'Bonjour')).texte).toBe(`${TEXTE_REPONSE_IMPOSSIBLE} ${PHRASE_CONTACT}`);
    }
  });
});

describe('limites d’exécution', () => {
  it('un membre envoie son 20e message du jour, puis le 21e est bloqué sans appel au modèle', async () => {
    figerHorloge('2026-12-20T18:00:00+01:00');
    const cookie = await chat.seConnecter('tom');
    await simulerJournal('tom', await chat.conversationDe(cookie), messagesSimules(19));

    chat.utiliserModele(fauxModele([reponseTexte('Voilà !')]));
    expect((await chat.envoyer(cookie, { message: '20e message' })).status).toBe(200);

    chat.utiliserModele(MODELE_INTERDIT);
    const bloque = await chat.envoyer(cookie, { message: '21e message' });
    expect(bloque.status).toBe(429);
    const corps = (await bloque.json()) as { erreur: string; message: string };
    expect(corps).toEqual({ erreur: 'limite_atteinte', message: `${TEXTES_LIMITE.messages_du_jour} ${PHRASE_CONTACT}` });
    expect(corps.message).toContain(TELEPHONE_RESPONSABLE);
  });

  it('le lendemain à minuit (heure de Bruxelles), le chat se rouvre', async () => {
    figerHorloge('2026-12-28T23:59:00+01:00');
    const cookie = await chat.seConnecter('tom');
    await simulerJournal('tom', await chat.conversationDe(cookie), messagesSimules(20));
    expect((await chat.envoyer(cookie, { message: 'Encore ?' })).status).toBe(429);

    figerHorloge('2026-12-29T00:00:00+01:00');
    chat.utiliserModele(fauxModele([reponseTexte('Bonjour !')]));
    expect((await chat.envoyer(await chat.seConnecter('tom'), { message: 'Bonjour' })).status).toBe(200);
  });

  it('le responsable n’a pas de limite de messages', async () => {
    figerHorloge('2026-12-22T10:00:00+01:00');
    const cookie = await chat.seConnecter('chef');
    await simulerJournal('chef', await chat.conversationDe(cookie), messagesSimules(25));
    chat.utiliserModele(fauxModele([reponseTexte('Bonjour !')]));
    expect((await chat.envoyer(cookie, { message: '26e message' })).status).toBe(200);
  });

  it('plafond de 0,10 $ par conversation : arrêt, puis une nouvelle conversation repart', async () => {
    figerHorloge('2026-12-23T10:00:00+01:00');
    const cookie = await chat.seConnecter('lea');
    await simulerJournal('lea', await chat.conversationDe(cookie), [{ type: 'appel_modele', contenu: {}, coutDollars: 0.0999 }]);
    chat.utiliserModele(fauxModele([reponseTexte('Encore une réponse.')]));
    expect((await chat.envoyer(cookie, { message: 'Sous le plafond' })).status).toBe(200);

    chat.utiliserModele(MODELE_INTERDIT);
    const bloque = await chat.envoyer(cookie, { message: 'Au plafond' });
    expect(bloque.status).toBe(429);
    expect(await bloque.json()).toEqual({ erreur: 'limite_atteinte', message: `${TEXTES_LIMITE.cout_conversation} ${PHRASE_CONTACT}` });

    chat.utiliserModele(fauxModele([reponseTexte('Bonjour !')]));
    expect((await chat.envoyer(await chat.seConnecter('lea'), { message: 'Nouvelle conversation' })).status).toBe(200);
  });

  it('plafond atteint pendant la boucle : le bot s’arrête avant l’appel suivant au modèle', async () => {
    figerHorloge('2026-12-24T10:00:00+01:00');
    const cookie = await chat.seConnecter('lea');
    // Un premier appel très long : 1 million de tokens en entrée, au tarif long, soit 0,50 $.
    chat.utiliserModele(fauxModele([demandeOutils([{ nom: 'lister_creneaux', parametres: {} }], { input_tokens: 1_000_000, output_tokens: 0 })]));
    const reponse = await chat.envoyer(cookie, { message: 'Tout le mois ?' });
    expect(reponse.status).toBe(429);
    expect(((await reponse.json()) as { message: string }).message).toBe(`${TEXTES_LIMITE.cout_conversation} ${PHRASE_CONTACT}`);
  });

  it('plafond de 2 $ par jour pour les membres : ils sont arrêtés, le responsable continue', async () => {
    figerHorloge('2026-12-26T10:00:00+01:00');
    const tom = await chat.seConnecter('tom');
    await simulerJournal('tom', await chat.conversationDe(tom), [{ type: 'appel_modele', contenu: {}, coutDollars: 2 }]);

    const bloque = await chat.envoyer(await chat.seConnecter('lea'), { message: 'Bonjour' });
    expect(bloque.status).toBe(429);
    expect(((await bloque.json()) as { message: string }).message).toBe(`${TEXTES_LIMITE.cout_du_jour} ${PHRASE_CONTACT}`);

    chat.utiliserModele(fauxModele([reponseTexte('Bonjour !')]));
    expect((await chat.envoyer(await chat.seConnecter('chef'), { message: 'Bonjour' })).status).toBe(200);
  });

  it('les conversations du responsable n’entrent pas dans le plafond du jour', async () => {
    figerHorloge('2026-12-27T10:00:00+01:00');
    const chef = await chat.seConnecter('chef');
    await simulerJournal('chef', await chat.conversationDe(chef), [{ type: 'appel_modele', contenu: {}, coutDollars: 5 }]);
    chat.utiliserModele(fauxModele([reponseTexte('Bonjour !')]));
    expect((await chat.envoyer(await chat.seConnecter('lea'), { message: 'Bonjour' })).status).toBe(200);
  });

  it('chaque limite atteinte laisse une ligne au journal', async () => {
    const { rows } = await chat.db.query<{ limite: string }>(
      "SELECT contenu->>'limite' AS limite FROM journal WHERE type_evenement = 'limite_atteinte'",
    );
    expect(new Set(rows.map((ligne) => ligne.limite))).toEqual(
      new Set(['messages_du_jour', 'cout_conversation', 'cout_du_jour', 'appels_outils']),
    );
  });
});
