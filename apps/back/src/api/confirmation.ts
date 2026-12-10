/**
 * Route du bouton : `POST /api/confirmation` (SPEC.md, « Validation humaine »). Seule porte vers une écriture
 * depuis le chat. Le navigateur envoie l'identifiant de l'action et la décision ; la personne vient de la session.
 */
import { maintenant } from '@creno/server-kit';
import { confirmationDemandeSchema } from '@creno/shared';
import { Router } from 'express';
import { traiterClic } from '../confirmation/clic.js';
import { journaliser, repondreErreur, sessionDe, type Dependances } from './commun.js';
import { exigerSession } from './gardes.js';

/**
 * Route du clic sur « Confirmer » ou « Annuler ».
 *
 * Réponses :
 * - 200 : `ConfirmationReponse` (effectué, abandonné ou refusé), avec un texte écrit par le code ;
 * - 400 : demande mal formée (identifiant absent ou invalide, décision inconnue, clé en trop) ;
 * - 404 : action inconnue, ou qui n'appartient pas à la conversation en cours de cette personne ;
 * - 503 : le serveur d'outils ne répond pas ; l'action reste en attente.
 * Sans session : 401. Depuis un autre site : 403 (gardes communes).
 */
export function routesConfirmation(dependances: Dependances): Router {
  const routes = Router();

  routes.post('/confirmation', exigerSession(dependances), async (requete, reponse) => {
    const session = sessionDe(reponse);
    const lecture = confirmationDemandeSchema.safeParse(requete.body);
    if (!lecture.success) {
      await journaliser(dependances.journal, {
        type: 'refus_garde_fou',
        conversationId: session.conversationId,
        membreId: session.membre.id,
        contenu: { garde: 'entree', raison: 'confirmation_invalide' },
      });
      repondreErreur(reponse, 400, 'demande_invalide', 'Demande invalide.');
      return;
    }

    const issue = await traiterClic(dependances, session, lecture.data, maintenant());
    if (issue.type === 'inconnue') {
      repondreErreur(reponse, 404, 'action_inconnue', 'Cette proposition n’existe pas, ou elle n’est plus liée à cette conversation.');
    } else if (issue.type === 'indisponible') {
      repondreErreur(reponse, 503, 'service_indisponible', issue.texte);
    } else {
      reponse.json(issue.reponse);
    }
  });

  return routes;
}
