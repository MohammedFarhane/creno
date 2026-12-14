/**
 * Route de la page « Mes réservations » : `GET /api/mon-espace` (SPEC.md, « Sur les pages »). Lecture seule.
 * La personne vient de la session ; ses réservations viennent du serveur d'outils, seule porte vers les
 * réservations, avec l'origine « page ». Le modèle n'intervient pas.
 */
import { mesReservationsResultatSchema, OUTIL_MES_RESERVATIONS, type MonEspaceReponse } from '@creno/shared';
import { Router } from 'express';
import { avecContact } from '../agent/contact.js';
import { journaliser, repondreErreur, sessionDe, type Dependances } from './commun.js';
import { exigerSession } from './gardes.js';

/** Texte montré quand les réservations ne peuvent pas être lues. Écrit par le code, au tutoiement. */
export const TEXTE_MON_ESPACE_INDISPONIBLE = 'Tes réservations ne peuvent pas être affichées pour le moment. Réessaie dans un instant.';

/**
 * Route de la page « Mes réservations ».
 *
 * Elle n'accepte aucun paramètre : `mes_reservations` est appelé sans `membreViseId`, pour la personne de la
 * session seulement, même pour le responsable. Rien de ce que le navigateur envoie n'est transmis.
 *
 * Réponses :
 * - 200 : `MonEspaceReponse`, les réservations dont la séance n'est pas terminée ;
 * - 503 : le serveur d'outils ne répond pas, ou sa réponse ne peut pas être lue ; l'erreur va au journal.
 * Sans session : 401 (garde commune).
 */
export function routesMonEspace(dependances: Dependances): Router {
  const routes = Router();

  routes.get('/mon-espace', exigerSession(dependances), async (_requete, reponse) => {
    const session = sessionDe(reponse);
    const identite = { membreId: session.membre.id, profil: session.membre.profil, origine: 'page' } as const;
    let message: string;
    try {
      const resultat = await dependances.outils.appeler(identite, OUTIL_MES_RESERVATIONS.nom, {});
      const lecture = mesReservationsResultatSchema.safeParse(resultat.structuredContent);
      if (resultat.isError !== true && lecture.success) {
        const corps: MonEspaceReponse = { reservations: lecture.data.reservations };
        reponse.json(corps);
        return;
      }
      message = 'réponse illisible ou refusée';
    } catch (echec) {
      message = echec instanceof Error ? echec.message : String(echec);
    }
    await journaliser(dependances.journal, {
      type: 'erreur',
      conversationId: session.conversationId,
      membreId: session.membre.id,
      contenu: { etape: 'outil', origine: 'page', outil: OUTIL_MES_RESERVATIONS.nom, message },
    });
    repondreErreur(reponse, 503, 'service_indisponible', avecContact(TEXTE_MON_ESPACE_INDISPONIBLE, session.membre.profil));
  });

  return routes;
}
