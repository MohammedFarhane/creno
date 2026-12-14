/**
 * Routes de la page d'administration (SPEC.md, « Sur les pages », décisions du 14 décembre 2026), réservées au
 * responsable : lectures (créneaux d'une période, inscrits d'un créneau, lieux) et propositions d'écriture sur un
 * créneau, confirmées ensuite par le même bouton que le chat. Tout passe par le serveur d'outils, seule porte vers
 * les créneaux et les réservations, avec l'origine « page ».
 */
import { maintenant } from '@creno/server-kit';
import {
  ajouterCreneauParametresSchema,
  annulerCreneauParametresSchema,
  listeInscritsParametresSchema,
  listeInscritsResultatSchema,
  listerCreneauxParametresSchema,
  listerCreneauxResultatSchema,
  listerLieuxResultatSchema,
  modifierCreneauParametresSchema,
  OUTIL_AJOUTER_CRENEAU,
  OUTIL_ANNULER_CRENEAU,
  OUTIL_LISTE_INSCRITS,
  OUTIL_LISTER_CRENEAUX,
  OUTIL_LISTER_LIEUX,
  OUTIL_MODIFIER_CRENEAU,
} from '@creno/shared';
import { Router, type Response } from 'express';
import type * as z from 'zod';
import type { Session } from '../auth/sessions.js';
import { proposerAction } from '../confirmation/actions.js';
import { lireEcriture } from '../confirmation/ecritures.js';
import { texteDuResultat } from '../tools-client/client-outils.js';
import { journaliser, repondreErreur, sessionDe, type Dependances } from './commun.js';
import { exigerResponsable, exigerSession } from './gardes.js';

/** Texte montré quand le serveur d'outils ne répond pas. Écrit par le code, au tutoiement, sans contact : c'est le responsable. */
export const TEXTE_ADMINISTRATION_INDISPONIBLE =
  'Ces informations ne peuvent pas être affichées pour le moment. Réessaie dans un instant.';

/** Texte montré quand une proposition d'écriture n'a pas pu être vérifiée. Rien n'a été fait, et la page le dit. */
export const TEXTE_PROPOSITION_INDISPONIBLE = 'Le service ne répond pas pour le moment : rien n’a été fait. Réessaie dans un instant.';

/**
 * Les trois écritures de la page : le chemin de la route, l'outil appelé, et le schéma partagé de ses paramètres.
 * Le corps de la requête est exactement les paramètres de l'outil, vérifiés par le même schéma que le serveur d'outils.
 */
const ECRITURES: readonly { chemin: string; outil: string; schema: z.ZodType<Record<string, unknown>> }[] = [
  { chemin: 'ajout', outil: OUTIL_AJOUTER_CRENEAU.nom, schema: ajouterCreneauParametresSchema },
  { chemin: 'modification', outil: OUTIL_MODIFIER_CRENEAU.nom, schema: modifierCreneauParametresSchema },
  { chemin: 'annulation', outil: OUTIL_ANNULER_CRENEAU.nom, schema: annulerCreneauParametresSchema },
];

/**
 * Routes de la page d'administration.
 *
 * Lectures :
 * - `GET /administration/creneaux?du=AAAA-MM-JJ&au=AAAA-MM-JJ` : `ListerCreneauxResultat`, créneaux annulés compris ;
 * - `GET /administration/creneaux/:id/inscrits` : `ListeInscritsResultat` ;
 * - `GET /administration/lieux` : `ListerLieuxResultat`, pour le formulaire.
 *
 * Propositions d'écriture, dont le corps est exactement les paramètres de l'outil :
 * - `POST /administration/creneaux/ajout`, `…/modification` et `…/annulation` : `ActionEnAttente`. Rien n'est écrit :
 *   le clic passera par `POST /api/confirmation`, comme dans le chat.
 *
 * Réponses : 200 ; 400 demande mal formée ; 401 sans session ; 403 pour un membre, sans appel au serveur d'outils
 * (et, pour une écriture, depuis un autre site : garde commune) ; 422 quand le serveur d'outils refuse, avec son texte ;
 * 503 quand il ne répond pas, ou que sa réponse ne peut pas être lue. Le back ne refait aucune règle : elles vivent
 * dans le serveur d'outils (CLAUDE.md, « Le code décide »).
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

  routes.get('/administration/lieux', ...gardes, async (_requete, reponse) => {
    await lireAuServeurOutils(dependances, sessionDe(reponse), reponse, OUTIL_LISTER_LIEUX.nom, {}, listerLieuxResultatSchema);
  });

  for (const { chemin, outil, schema } of ECRITURES) {
    routes.post(`/administration/creneaux/${chemin}`, ...gardes, async (requete, reponse) => {
      const session = sessionDe(reponse);
      const parametres = schema.safeParse(requete.body);
      if (!parametres.success) {
        await refuserDemande(dependances, session, reponse, 'ecriture_invalide');
        return;
      }
      await proposerEcriture(dependances, session, reponse, outil, parametres.data);
    });
  }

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
  await signalerPanne(dependances, session, reponse, outil, message, TEXTE_ADMINISTRATION_INDISPONIBLE);
}

/**
 * Vérifie une écriture à blanc pour la page, puis la met en attente du clic (SPEC.md, « Validation humaine »).
 *
 * L'outil est appelé avec l'origine « page » : le serveur d'outils vérifie tout et n'écrit rien. Une écriture
 * acceptable rejoint la table des actions en attente, avec son empreinte et son délai, exactement comme dans le chat :
 * elle remplace la proposition en attente de la conversation, s'il y en a une. Un refus devient 422 avec le texte du
 * serveur d'outils. L'appel est noté au journal, sans identifiant d'appel : il ne sera pas rejoué au modèle.
 */
async function proposerEcriture(
  dependances: Dependances,
  session: Session,
  reponse: Response,
  outil: string,
  parametres: Record<string, unknown>,
): Promise<void> {
  const identite = { membreId: session.membre.id, profil: session.membre.profil, origine: 'page' } as const;
  let message: string;
  try {
    const resultat = await dependances.outils.appeler(identite, outil, parametres);
    const erreur = resultat.isError === true;
    await journaliser(dependances.journal, {
      type: 'appel_outil',
      conversationId: session.conversationId,
      membreId: session.membre.id,
      contenu: { origine: 'page', outil, parametres, resultat: texteDuResultat(resultat), erreur },
    });
    if (erreur) {
      repondreErreur(reponse, 422, 'demande_refusee', texteDuResultat(resultat));
      return;
    }
    const ecriture = lireEcriture(outil, resultat.structuredContent, parametres);
    if (ecriture?.statut === 'refusee') {
      repondreErreur(reponse, 422, 'demande_refusee', ecriture.resume);
      return;
    }
    if (ecriture?.statut === 'a_confirmer') {
      const { resume, avertissements, parametresDuClic } = ecriture;
      const proposition = { outil, parametres: parametresDuClic, resume, avertissements };
      reponse.json(await proposerAction(dependances.db, dependances.secretEmpreinte, session, proposition, maintenant()));
      return;
    }
    // Résultat illisible, ou déjà écrit : impossible à blanc, donc anormal.
    message = 'réponse illisible ou inattendue';
  } catch (echec) {
    message = echec instanceof Error ? echec.message : String(echec);
  }
  await signalerPanne(dependances, session, reponse, outil, message, TEXTE_PROPOSITION_INDISPONIBLE);
}

/** Serveur d'outils injoignable, ou réponse illisible : l'erreur va au journal, la page reçoit 503 et un texte du code. */
async function signalerPanne(
  dependances: Dependances,
  session: Session,
  reponse: Response,
  outil: string,
  message: string,
  texte: string,
): Promise<void> {
  await journaliser(dependances.journal, {
    type: 'erreur',
    conversationId: session.conversationId,
    membreId: session.membre.id,
    contenu: { etape: 'outil', origine: 'page', outil, message },
  });
  repondreErreur(reponse, 503, 'service_indisponible', texte);
}
