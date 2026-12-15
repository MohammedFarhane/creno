/**
 * Application HTTP du back (Express). Séparée du démarrage pour que les tests la lancent sur un port libre,
 * avec la base de test et une horloge figée. L'origine est vérifiée avant tout le reste.
 */
import express, { type ErrorRequestHandler, type Express } from 'express';
import { routesChat } from './api/chat.js';
import { routesConfirmation } from './api/confirmation.js';
import { routesAdministration } from './api/administration.js';
import { routesConnexion } from './api/connexion.js';
import { routesCouts } from './api/couts.js';
import { routesMonEspace } from './api/mon-espace.js';
import { journaliser, repondreErreur, type Dependances } from './api/commun.js';
import { exigerOrigine } from './api/gardes.js';

/** Taille maximale d'une requête : un message de 1 000 caractères y tient largement. */
const TAILLE_MAX_REQUETE = '10kb';

/** Construit l'application : `/sante` pour Docker, puis les routes de l'API sous `/api`. */
export function creerApplication(dependances: Dependances): Express {
  const application = express();
  // N'annonce pas « Express » dans les en-têtes : inutile de renseigner un attaquant.
  application.disable('x-powered-by');

  application.get('/sante', (_requete, reponse) => {
    reponse.json({ etat: 'ok' });
  });

  application.use('/api', exigerOrigine(dependances));
  application.use('/api', express.json({ limit: TAILLE_MAX_REQUETE }));
  application.use('/api', routesConnexion(dependances));
  application.use('/api', routesChat(dependances));
  application.use('/api', routesConfirmation(dependances));
  application.use('/api', routesMonEspace(dependances));
  application.use('/api', routesAdministration(dependances));
  application.use('/api', routesCouts(dependances));

  application.use('/api', (_requete, reponse) => {
    repondreErreur(reponse, 404, 'route_inconnue', 'Route inconnue.');
  });

  const gererErreur: ErrorRequestHandler = async (erreur: unknown, requete, reponse, _suite) => {
    const statut = (erreur as { status?: unknown }).status;
    if (statut === 400 || statut === 413) {
      repondreErreur(reponse, statut, 'demande_invalide', 'Demande invalide.');
      return;
    }
    // Erreur imprévue : journalisée, jamais montrée telle quelle (elle peut contenir des détails techniques).
    await journaliser(dependances.journal, {
      type: 'erreur',
      conversationId: null,
      membreId: reponse.locals.session?.membre.id ?? null,
      contenu: { route: requete.path, message: erreur instanceof Error ? erreur.message : String(erreur) },
    });
    repondreErreur(reponse, 500, 'erreur_interne', 'Une erreur est survenue. Réessaie dans un instant.');
  };
  application.use(gererErreur);

  return application;
}
