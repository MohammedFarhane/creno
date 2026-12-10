/**
 * Routes de connexion : se connecter, se déconnecter, savoir qui est connecté, commencer une nouvelle conversation.
 * SPEC.md, « Comptes et niveaux », « Garde-fous retenus » (Session, Connexion) et « Tables techniques » (Conversation).
 */
import { maintenant } from '@creno/server-kit';
import { connexionDemandeSchema, type SessionInfo } from '@creno/shared';
import { Router, type CookieOptions } from 'express';
import { verifierConnexion } from '../auth/connexion.js';
import {
  DUREE_SESSION_MS,
  lireSession,
  NOM_COOKIE_SESSION,
  nouvelleConversation,
  ouvrirSession,
} from '../auth/sessions.js';
import { DUREE_BLOCAGE_MINUTES, ECHECS_AVANT_BLOCAGE } from '../config/settings.js';
import * as requetes from '../db/requetes.js';
import { journaliser, lireCookie, repondreErreur, sessionDe, type Dependances } from './commun.js';
import { exigerSession } from './gardes.js';

/**
 * Réglages du cookie de session :
 * - httpOnly : les scripts de la page ne peuvent pas le lire ;
 * - sameSite strict : le navigateur ne l'envoie jamais depuis un autre site ;
 * - pas de `secure` : l'application tourne en HTTP sur le poste. En production, HTTPS et `secure` sont indispensables.
 */
const OPTIONS_COOKIE: CookieOptions = { httpOnly: true, sameSite: 'strict', path: '/' };

const MESSAGE_IDENTIFIANTS = 'E-mail ou mot de passe incorrect.';
const MESSAGE_BLOQUE =
  `Compte bloqué après ${ECHECS_AVANT_BLOCAGE} essais manqués de suite. ` +
  `Réessaie dans ${DUREE_BLOCAGE_MINUTES} minutes au plus.`;

/** Les routes de connexion, à monter sous /api. */
export function routesConnexion(dependances: Dependances): Router {
  const routes = Router();

  routes.post('/connexion', async (requete, reponse) => {
    const demande = connexionDemandeSchema.safeParse(requete.body);
    if (!demande.success) {
      repondreErreur(reponse, 400, 'demande_invalide', demande.error.issues[0]?.message ?? 'Demande invalide.');
      return;
    }

    const instant = maintenant();
    const resultat = await verifierConnexion(dependances.db, demande.data, instant);
    if (!resultat.ok) {
      // Ni l'adresse ni le mot de passe ne sont écrits au journal : seulement la raison et, s'il existe, le membre.
      await journaliser(dependances.journal, {
        type: 'refus_garde_fou',
        conversationId: null,
        membreId: resultat.membreId,
        contenu: { garde: 'connexion', raison: resultat.raison },
      });
      const bloque = resultat.raison === 'bloque';
      repondreErreur(reponse, 401, bloque ? 'compte_bloque' : 'identifiants_refuses', bloque ? MESSAGE_BLOQUE : MESSAGE_IDENTIFIANTS);
      return;
    }

    // Une session déjà ouverte dans ce navigateur est fermée : une seule à la fois.
    const ancienCookie = lireCookie(requete.get('cookie'), NOM_COOKIE_SESSION);
    const ancienne = ancienCookie === undefined ? undefined : await lireSession(dependances.db, ancienCookie, instant);
    if (ancienne !== undefined) {
      await requetes.fermerSession(dependances.db, ancienne.id, instant);
    }

    const cookie = await ouvrirSession(dependances.db, resultat.membreId, instant);
    const session = await lireSession(dependances.db, cookie, instant);
    if (session === undefined) {
      throw new Error('Session introuvable juste après sa création.');
    }
    reponse.cookie(NOM_COOKIE_SESSION, cookie, { ...OPTIONS_COOKIE, maxAge: DUREE_SESSION_MS });
    reponse.json(infoSession(session));
  });

  routes.post('/deconnexion', exigerSession(dependances), async (_requete, reponse) => {
    await requetes.fermerSession(dependances.db, sessionDe(reponse).id, maintenant());
    reponse.clearCookie(NOM_COOKIE_SESSION, OPTIONS_COOKIE);
    reponse.status(204).end();
  });

  routes.get('/session', exigerSession(dependances), (_requete, reponse) => {
    reponse.json(infoSession(sessionDe(reponse)));
  });

  routes.post('/conversation', exigerSession(dependances), async (_requete, reponse) => {
    await nouvelleConversation(dependances.db, sessionDe(reponse).id);
    reponse.status(204).end();
  });

  return routes;
}

/** Ce que le front sait de la personne connectée : ni identifiant, ni e-mail, ni numéro de conversation. */
function infoSession(session: ReturnType<typeof sessionDe>): SessionInfo {
  return { nom: session.membre.nom, profil: session.membre.profil, niveau: session.membre.niveau };
}
