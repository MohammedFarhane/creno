/**
 * Tests de l'appel à Claude, avec un faux réseau : aucun appel au vrai service, aucune clé réelle.
 * Ils vérifient la règle de la SPEC (« Gestion des erreurs ») sur le vrai SDK : 3 appels au total,
 * nouvelles tentatives seulement après un échec passager, attente totale bornée.
 */
import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { EFFORT_MODELE, MAX_TOKENS_REPONSE, MODELE } from '../config/settings.js';
import { creerModeleClaude } from './client.js';

const CLE_FACTICE = 'cle-factice-des-tests';
const DEMANDE = { system: 'Consignes', tools: [], messages: [{ role: 'user' as const, content: 'Bonjour' }] };

const MESSAGE_OK = {
  id: 'msg_test',
  type: 'message',
  role: 'assistant',
  model: MODELE,
  content: [{ type: 'text', text: 'Bonjour !' }],
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 5 },
};

function reponseJson(statut: number, corps: unknown, entetes: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { 'content-type': 'application/json', ...entetes } });
}

const ERREUR = (type: string) => ({ type: 'error', error: { type, message: type } });

/** Faux réseau : rend les réponses prévues, dans l'ordre, et garde chaque requête reçue. */
function fauxReseau(reponses: Array<() => Response | Promise<Response>>) {
  const requetes: { url: string; init: RequestInit }[] = [];
  const faux = (async (url: string | URL | Request, init?: RequestInit) => {
    requetes.push({ url: String(url), init: init ?? {} });
    const suivante = reponses[requetes.length - 1];
    if (suivante === undefined) {
      throw new Error('Appel en trop.');
    }
    return suivante();
  }) as typeof fetch;
  return { faux, requetes };
}

describe('appel à Claude', () => {
  it('envoie le modèle, la limite de tokens et l’effort des réglages, sans paramètre d’échantillonnage', async () => {
    const { faux, requetes } = fauxReseau([() => reponseJson(200, MESSAGE_OK)]);
    const reponse = await creerModeleClaude(CLE_FACTICE, { fetch: faux }).envoyer(DEMANDE);
    expect(reponse.content).toEqual([{ type: 'text', text: 'Bonjour !' }]);

    const corps = JSON.parse(String(requetes[0]?.init.body)) as Record<string, unknown>;
    expect(corps).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: MAX_TOKENS_REPONSE, output_config: { effort: EFFORT_MODELE } });
    expect(corps).not.toHaveProperty('temperature');
    // Le SDK 1.18.0 envoie la clé dans l'en-tête Authorization. C'est bien celle donnée par le code, pas une variable du poste.
    expect(new Headers(requetes[0]?.init.headers).get('authorization')).toBe(`Bearer ${CLE_FACTICE}`);
  });

  it('service surchargé deux fois (529), puis réponse : 3 appels, et la réponse arrive', async () => {
    const { faux, requetes } = fauxReseau([
      () => reponseJson(529, ERREUR('overloaded_error')),
      () => reponseJson(529, ERREUR('overloaded_error')),
      () => reponseJson(200, MESSAGE_OK),
    ]);
    await expect(creerModeleClaude(CLE_FACTICE, { fetch: faux }).envoyer(DEMANDE)).resolves.toMatchObject({ id: 'msg_test' });
    expect(requetes).toHaveLength(3);
  });

  it('panne qui dure (500) : 3 appels au total, puis une erreur', async () => {
    const { faux, requetes } = fauxReseau([0, 1, 2].map(() => () => reponseJson(500, ERREUR('api_error'))));
    await expect(creerModeleClaude(CLE_FACTICE, { fetch: faux }).envoyer(DEMANDE)).rejects.toBeInstanceOf(Anthropic.InternalServerError);
    expect(requetes).toHaveLength(3);
  });

  it('demande refusée (400) ou clé invalide (401) : aucune nouvelle tentative', async () => {
    for (const [statut, type] of [[400, 'invalid_request_error'], [401, 'authentication_error']] as const) {
      const { faux, requetes } = fauxReseau([() => reponseJson(statut, ERREUR(type))]);
      await expect(creerModeleClaude(CLE_FACTICE, { fetch: faux }).envoyer(DEMANDE)).rejects.toBeInstanceOf(Anthropic.APIError);
      expect(requetes).toHaveLength(1);
    }
  });

  it('délai dépassé à chaque appel : 3 appels, puis une erreur de délai', async () => {
    const neRepondJamais = (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Délai dépassé', 'AbortError')));
      });
    let appels = 0;
    const faux = ((url: string, init?: RequestInit) => {
      appels += 1;
      return neRepondJamais(url, init);
    }) as typeof fetch;
    await expect(creerModeleClaude(CLE_FACTICE, { fetch: faux, delaiAppelMs: 50 }).envoyer(DEMANDE)).rejects.toBeInstanceOf(
      Anthropic.APIConnectionTimeoutError,
    );
    expect(appels).toBe(3);
  });

  it('un service qui demande d’attendre une minute (retry-after) ne fait pas dépasser l’attente maximale', async () => {
    const { faux } = fauxReseau([() => reponseJson(429, ERREUR('rate_limit_error'), { 'retry-after': '60' })]);
    const debut = performance.now();
    await expect(creerModeleClaude(CLE_FACTICE, { fetch: faux, attenteMaxMs: 300 }).envoyer(DEMANDE)).rejects.toThrow();
    expect(performance.now() - debut).toBeLessThan(5000);
  });
});
