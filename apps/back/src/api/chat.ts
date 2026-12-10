/**
 * Route du chat : `POST /api/chat` (SPEC.md, « Architecture », points 1 à 4, et « Sorties », Dans le chat).
 * La personne vient de la session et la conversation aussi : le navigateur n'envoie que le texte du message.
 * Un seul message à la fois par membre (SPEC.md, « Gestion des erreurs et limites d'exécution »).
 */
import { Router } from 'express';
import { traiterMessage, type IssueMessage } from '../agent/orchestrator.js';
import { lireMessage } from '../guardrails/input.js';
import { journaliser, repondreErreur, sessionDe, type Dependances } from './commun.js';
import { exigerSession } from './gardes.js';

/** Texte affiché quand un message arrive pendant que le bot répond encore au précédent. */
export const TEXTE_MESSAGE_EN_COURS = 'Attends ma réponse avant d’envoyer un autre message.';

/**
 * Routes du chat.
 *
 * Réponses :
 * - 200 : `ChatReponse` (texte du bot, cartes des créneaux, action en attente) ;
 * - 400 : message vide, trop long ou demande mal formée, sans appel au modèle ;
 * - 409 : le bot répond encore à un message précédent de ce membre, avec un texte fixe ;
 * - 429 : une limite est atteinte (messages du jour, coût, appels d'outils), avec un texte fixe ;
 * - 503 : Claude reste injoignable après les nouvelles tentatives.
 */
export function routesChat(dependances: Dependances): Router {
  const routes = Router();
  // Membres dont un message est en cours de traitement. Sans cette garde, deux messages simultanés passeraient
  // tous deux le contrôle des 20 messages du jour, et deux propositions d'une même conversation se heurteraient.
  // Elle vit dans la mémoire du back : elle suffit tant qu'un seul back tourne, comme dans Docker.
  const membresEnCours = new Set<number>();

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

    // Aucune attente entre la vérification et l'ajout : Node exécute ces deux lignes d'un seul tenant,
    // aucune autre requête ne peut s'intercaler.
    if (membresEnCours.has(session.membre.id)) {
      await journaliser(dependances.journal, {
        type: 'refus_garde_fou',
        conversationId: session.conversationId,
        membreId: session.membre.id,
        contenu: { garde: 'un_message_a_la_fois' },
      });
      repondreErreur(reponse, 409, 'message_en_cours', TEXTE_MESSAGE_EN_COURS);
      return;
    }
    membresEnCours.add(session.membre.id);
    let issue: IssueMessage;
    try {
      issue = await traiterMessage(dependances, session, lecture.message);
    } finally {
      membresEnCours.delete(session.membre.id);
    }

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
