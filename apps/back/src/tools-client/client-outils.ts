/**
 * Client MCP du back vers le serveur d'outils, pour le chat aujourd'hui et pour les pages plus tard.
 * Une seule connexion, gardée ouverte ; un jeton signé neuf, propre à la personne, part avec chaque appel.
 * SPEC.md, « Architecture », points 7 et 10.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { Client, StreamableHTTPClientTransport, type CallToolResult } from '@modelcontextprotocol/client';
import { signerJeton, type Identite } from '@creno/server-kit';
import { DELAI_APPEL_OUTIL_SECONDES, DUREE_JETON_SECONDES } from '../config/settings.js';

/** Ce que le reste du back sait faire avec le serveur d'outils. Les tests peuvent en fournir un faux. */
export interface ClientOutils {
  /**
   * Appelle un outil au nom d'une personne. L'identité vient de la session, jamais du modèle.
   * @returns le résultat de l'outil, tel que le serveur d'outils l'a écrit.
   * @throws Error si le serveur d'outils est injoignable ou refuse le jeton.
   */
  appeler(identite: Identite, outil: string, parametres: Record<string, unknown>): Promise<CallToolResult>;
  /** Ferme la connexion (arrêt du back, fin des tests). */
  fermer(): Promise<void>;
}

/**
 * Crée le client du serveur d'outils.
 *
 * Le SDK MCP lit le jeton au moment d'envoyer chaque requête HTTP, par la fonction `token` ci-dessous.
 * Plusieurs personnes peuvent appeler en même temps sur la même connexion : chaque appel range son jeton
 * dans un `AsyncLocalStorage`. Cet outil de Node garde une valeur propre à un appel et à tout ce qu'il déclenche,
 * comme une variable locale qui suivrait l'appel jusque dans le SDK. Hors d'un appel, il n'y a aucun jeton :
 * la requête part sans, et le serveur d'outils la refuse.
 *
 * La connexion s'ouvre au premier appel, avec le jeton de cet appel. Si elle n'a pas pu s'ouvrir (serveur d'outils
 * pas encore démarré), l'appel échoue et l'appel suivant en ouvre une neuve : le SDK ne réutilise pas un transport
 * qui a déjà servi.
 *
 * @param options.url adresse du serveur MCP (`TOOLS_URL`).
 * @param options.secret secret de signature (`TOKEN_SECRET`), partagé avec le serveur d'outils.
 */
export function creerClientOutils(options: { url: URL; secret: string }): ClientOutils {
  const jetonDeLAppel = new AsyncLocalStorage<string>();
  let connexion: Promise<Client> | undefined;

  async function ouvrir(): Promise<Client> {
    const client = new Client({ name: 'creno-back', version: '0.1.0' });
    const transport = new StreamableHTTPClientTransport(options.url, {
      authProvider: { token: async () => jetonDeLAppel.getStore() },
    });
    try {
      await client.connect(transport);
      return client;
    } catch (erreur) {
      await client.close().catch(() => undefined);
      throw erreur;
    }
  }

  function connecter(): Promise<Client> {
    connexion ??= ouvrir().catch((erreur: unknown) => {
      connexion = undefined;
      throw erreur;
    });
    return connexion;
  }

  return {
    async appeler(identite, outil, parametres) {
      const jeton = await signerJeton(identite, options.secret, DUREE_JETON_SECONDES);
      return jetonDeLAppel.run(jeton, async () => {
        const client = await connecter();
        return client.callTool({ name: outil, arguments: parametres }, { timeout: DELAI_APPEL_OUTIL_SECONDES * 1000 });
      });
    },
    async fermer() {
      const client = await connexion?.catch(() => undefined);
      await client?.close();
    },
  };
}

/** Le texte d'un résultat d'outil, tel que le serveur d'outils l'a écrit. */
export function texteDuResultat(resultat: CallToolResult): string {
  return resultat.content
    .flatMap((bloc) => (bloc.type === 'text' ? [bloc.text] : []))
    .join('\n');
}
