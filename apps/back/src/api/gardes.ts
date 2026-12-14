/**
 * Trois gardes placées devant les routes (SPEC.md, « Garde-fous retenus », Session, et « Sur les pages ») :
 * l'origine, vérifiée sur toute route qui écrit ; la session, exigée sur toute route réservée aux personnes connectées ;
 * le profil responsable, exigé sur les routes de la page d'administration.
 */
import { maintenant } from '@creno/server-kit';
import type { RequestHandler } from 'express';
import { lireSession, NOM_COOKIE_SESSION } from '../auth/sessions.js';
import { journaliser, lireCookie, repondreErreur, sessionDe, type Dependances } from './commun.js';

const METHODES_SANS_ECRITURE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Refuse toute requête qui écrit sans venir du front : l'en-tête `Origin` doit figurer dans la liste blanche.
 * Un en-tête absent est refusé aussi. Les navigateurs l'envoient sur ces requêtes, et un autre site ne peut pas le falsifier.
 */
export function exigerOrigine(dependances: Dependances): RequestHandler {
  return async (requete, reponse, suite) => {
    if (METHODES_SANS_ECRITURE.has(requete.method)) {
      suite();
      return;
    }
    const origine = requete.get('origin');
    if (origine !== undefined && dependances.originesPermises.includes(origine)) {
      suite();
      return;
    }
    await journaliser(dependances.journal, {
      type: 'refus_garde_fou',
      conversationId: null,
      membreId: null,
      contenu: { garde: 'origine', origine: origine ?? null, route: requete.path },
    });
    repondreErreur(reponse, 403, 'origine_refusee', 'Demande refusée.');
  };
}

/** Exige une session ouverte et non expirée ; la range dans `res.locals.session`. Sinon : 401. */
export function exigerSession(dependances: Dependances): RequestHandler {
  return async (requete, reponse, suite) => {
    const cookie = lireCookie(requete.get('cookie'), NOM_COOKIE_SESSION);
    const session = cookie === undefined ? undefined : await lireSession(dependances.db, cookie, maintenant());
    if (session === undefined) {
      repondreErreur(reponse, 401, 'non_connecte', 'Connecte-toi pour continuer.');
      return;
    }
    reponse.locals.session = session;
    suite();
  };
}

/**
 * Exige le profil responsable ; se place après `exigerSession`. Un membre reçoit 403, et la route s'arrête là :
 * le serveur d'outils n'est pas appelé. Il vérifie de toute façon lui-même le profil (SPEC.md, « Outils ») :
 * cette garde évite seulement un appel inutile et dit clairement pourquoi la page est refusée.
 */
export function exigerResponsable(dependances: Dependances): RequestHandler {
  return async (requete, reponse, suite) => {
    const session = sessionDe(reponse);
    if (session.membre.profil === 'responsable') {
      suite();
      return;
    }
    await journaliser(dependances.journal, {
      type: 'refus_garde_fou',
      conversationId: session.conversationId,
      membreId: session.membre.id,
      contenu: { garde: 'responsable', route: requete.path },
    });
    repondreErreur(reponse, 403, 'reserve_au_responsable', 'Cette page est réservée au responsable.');
  };
}
