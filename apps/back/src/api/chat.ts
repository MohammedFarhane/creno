/**
 * Route du chat : `POST /api/chat` (SPEC.md, « Architecture », points 1 à 4, et « Sorties », Dans le chat).
 * La personne vient de la session et la conversation aussi : le navigateur n'envoie que le texte du message.
 */
import { Router } from 'express';
import { traiterMessage } from '../agent/orchestrator.js';
import { lireMessage } from '../guardrails/input.js';
import { journaliser, repondreErreur, sessionDe, type Dependances } from './commun.js';
import { exigerSession } from './gardes.js';

/**
 * Routes du chat.
 *
 * Réponses :
 * - 200 : `ChatReponse` (texte du bot, cartes des créneaux, action en attente) ;
 * - 400 : message vide, trop long ou demande mal formée, sans appel au modèle ;
 * - 429 : une limite est atteinte (messages du jour, coût, appels d'outils), avec un texte fixe ;
 * - 503 : Claude reste injoignable après les nouvelles tentatives.
 */
export function routesChat(dependances: Dependances): Router {
  const routes = Router();

  routes.post('/chat', exigerSession(dependances), async (requete, reponse) => {
    const session = sessionDe(reponse);
    const lecture = lireMessage(requete.body);
    if (!lecture.accepte) {
      await journaliser(dependances.journal, {
        type: 'refus_garde_fou',
        conversationId: session.conversationId,
        membreId: session.membre.id,
        contenu: { garde: 'entree', raison: lecture.raison },
      });
      repondreErreur(reponse, 400, 'message_refuse', lecture.texte);
      return;
    }

    const issue = await traiterMessage(dependances, session, lecture.message);
    if (issue.type === 'limite') {
      repondreErreur(reponse, 429, 'limite_atteinte', issue.texte);
    } else if (issue.type === 'indisponible') {
      repondreErreur(reponse, 503, 'bot_indisponible', issue.texte);
    } else {
      reponse.json(issue.reponse);
    }
  });

  return routes;
}
