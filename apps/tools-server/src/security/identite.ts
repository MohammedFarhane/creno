/**
 * Vérification du jeton signé, à l'entrée du serveur MCP (SPEC.md, « Architecture », point 7).
 * Sans jeton valable, aucune requête n'atteint les outils, pas même la liste des outils.
 * L'identité passe ensuite aux outils par le SDK MCP (`authInfo`), jamais par les paramètres du modèle.
 */
import type { AuthInfo } from '@modelcontextprotocol/server';
import type { RequestHandler } from 'express';
import { identiteSchema, JetonInvalideError, verifierJeton, type Identite, type Journal } from '@creno/server-kit';
// Déclare la propriété `req.auth` d'Express, que le SDK MCP transmet aux outils.
import type {} from '@modelcontextprotocol/express';

/**
 * Filtre Express qui exige un jeton valable dans l'en-tête `Authorization: Bearer …`.
 *
 * On n'utilise pas `requireBearerAuth` du SDK : il contrôle l'expiration avec l'heure du système.
 * Ici, tout passe par `verifierJeton` de server-kit, qui lit l'horloge de Créno : les tests peuvent
 * la figer, et la règle « l'heure se lit à un seul endroit » est respectée.
 *
 * Refus : réponse 401, sans détail sur le secret, et une ligne au journal.
 */
export function exigerJeton(secret: string, dureeMaxSecondes: number, journal: Journal): RequestHandler {
  return async (req, res, next) => {
    const entete = req.headers.authorization;
    const jeton = entete?.startsWith('Bearer ') ? entete.slice('Bearer '.length) : undefined;
    try {
      const identite = await verifierJeton(jeton, secret, dureeMaxSecondes);
      req.auth = { token: jeton ?? '', clientId: 'creno-back', scopes: [], extra: { identite } };
      next();
    } catch (erreur) {
      const raison = erreur instanceof JetonInvalideError ? erreur.raison : 'invalide';
      await journal
        .ecrire({ type: 'refus_garde_fou', conversationId: null, membreId: null, contenu: { garde: 'jeton', raison } })
        .catch((echec: unknown) => console.error('Journal indisponible :', echec));
      res.status(401).json({ erreur: 'jeton_refuse', raison });
    }
  };
}

/**
 * Relit l'identité déposée par `exigerJeton`. Elle est revalidée par Zod : sans identité complète,
 * la requête échoue au lieu de continuer avec une identité vide.
 */
export function identiteDe(authInfo: AuthInfo | undefined): Identite {
  return identiteSchema.parse(authInfo?.extra?.identite);
}
