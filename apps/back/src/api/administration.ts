/**
 * Routes de lecture de la page d'administration (SPEC.md, « Sur les pages », décisions du 14 décembre 2026) :
 * les créneaux d'une période, statut compris, et les inscrits d'un créneau. Réservées au responsable. Les données
 * viennent du serveur d'outils, seule porte vers les créneaux et les réservations, avec l'origine « page ».
 */
import {
  listeInscritsParametresSchema,
  listeInscritsResultatSchema,
  listerCreneauxParametresSchema,
  listerCreneauxResultatSchema,
  OUTIL_LISTE_INSCRITS,
  OUTIL_LISTER_CRENEAUX,
} from '@creno/shared';
import { Router, type Response } from 'express';
import type * as z from 'zod';
import type { Session } from '../auth/sessions.js';
import { texteDuResultat } from '../tools-client/client-outils.js';
import { journaliser, repondreErreur, sessionDe, type Dependances } from './commun.js';
import { exigerResponsable, exigerSession } from './gardes.js';

/** Texte montré quand le serveur d'outils ne répond pas. Écrit par le code, au tutoiement, sans contact : c'est le responsable. */
export const TEXTE_ADMINISTRATION_INDISPONIBLE =
  'Ces informations ne peuvent pas être affichées pour le moment. Réessaie dans un instant.';

/**
 * Routes de lecture de la page d'administration.
 *
 * - `GET /administration/creneaux?du=AAAA-MM-JJ&au=AAAA-MM-JJ` : `ListerCreneauxResultat`, créneaux annulés compris ;
 * - `GET /administration/creneaux/:id/inscrits` : `ListeInscritsResultat`.
 *
 * Réponses : 200 ; 400 demande mal formée ; 401 sans session ; 403 pour un membre, sans appel au serveur d'outils ;
 * 422 quand le serveur d'outils refuse (période trop longue, créneau inconnu), avec son texte ; 503 quand il ne
 * répond pas, ou que sa réponse ne peut pas être lue. Le back ne refait aucune règle : elles vivent dans le serveur
 * d'outils (CLAUDE.md, « Le code décide »).
 */
export function routesAdministration(dependances: Dependances): Router {
  const routes = Router();
  const gardes = [exigerSession(dependances), exigerResponsable(dependances)];

  routes.get('/administration/creneaux', ...gardes, async (requete, reponse) => {
    const session = sessionDe(reponse);
    const parametres = listerCreneauxParametresSchema.safeParse(requete.query);
    if (!parametres.success) {
      await refuserDemande(dependances, session, reponse, 'periode_invalide');
      return;
    }
    await lireAuServeurOutils(dependances, session, reponse, OUTIL_LISTER_CRENEAUX.nom, parametres.data, listerCreneauxResultatSchema);
  });

  routes.get('/administration/creneaux/:id/inscrits', ...gardes, async (requete, reponse) => {
    const session = sessionDe(reponse);
    const texte = requete.params.id;
    // Seuls des chiffres deviennent un nombre : « 12abc », « 0x10 » ou « 1e2 » restent du texte, et le schéma les refuse.
    const creneauId = typeof texte === 'string' && /^\d+$/.test(texte) ? Number(texte) : texte;
    const parametres = listeInscritsParametresSchema.safeParse({ creneauId });
    if (!parametres.success) {
      await refuserDemande(dependances, session, reponse, 'creneau_invalide');
      return;
    }
    await lireAuServeurOutils(dependances, session, reponse, OUTIL_LISTE_INSCRITS.nom, parametres.data, listeInscritsResultatSchema);
  });

  return routes;
}

/** Demande mal formée : 400, avant tout appel au serveur d'outils ; la raison va au journal. */
async function refuserDemande(dependances: Dependances, session: Session, reponse: Response, raison: string): Promise<void> {
  await journaliser(dependances.journal, {
    type: 'refus_garde_fou',
    conversationId: session.conversationId,
    membreId: session.membre.id,
    contenu: { garde: 'entree', raison },
  });
  repondreErreur(reponse, 400, 'demande_invalide', 'Demande invalide.');
}

/**
 * Appelle un outil de lecture pour la personne de la session, avec l'origine « page », et renvoie son résultat
 * tel quel s'il suit le schéma attendu. Un refus du serveur d'outils devient 422 avec son texte ; une panne, ou une
 * réponse illisible, devient 503 et va au journal.
 */
async function lireAuServeurOutils<T>(
  dependances: Dependances,
  session: Session,
  reponse: Response,
  outil: string,
  parametres: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<void> {
  const identite = { membreId: session.membre.id, profil: session.membre.profil, origine: 'page' } as const;
  let message: string;
  try {
    const resultat = await dependances.outils.appeler(identite, outil, parametres);
    if (resultat.isError === true) {
      repondreErreur(reponse, 422, 'demande_refusee', texteDuResultat(resultat));
      return;
    }
    const lecture = schema.safeParse(resultat.structuredContent);
    if (lecture.success) {
      reponse.json(lecture.data);
      return;
    }
    message = 'réponse illisible';
  } catch (echec) {
    message = echec instanceof Error ? echec.message : String(echec);
  }
  await journaliser(dependances.journal, {
    type: 'erreur',
    conversationId: session.conversationId,
    membreId: session.membre.id,
    contenu: { etape: 'outil', origine: 'page', outil, message },
  });
  repondreErreur(reponse, 503, 'service_indisponible', TEXTE_ADMINISTRATION_INDISPONIBLE);
}
