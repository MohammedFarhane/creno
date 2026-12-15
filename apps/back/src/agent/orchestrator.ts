/**
 * Boucle d'appel d'outils, écrite à la main pour placer les contrôles entre le modèle et l'outil
 * (SPEC.md, « Socle », Agent, et « Architecture », points 2 à 4). Le modèle propose ; le code vérifie,
 * appelle le serveur d'outils au nom de la personne de la session, et note tout au journal.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { type Journal, maintenant, messageDErreur } from '@creno/server-kit';
import {
  listerCreneauxResultatSchema,
  mesReservationsResultatSchema,
  OUTIL_LISTER_CRENEAUX,
  OUTIL_MES_RESERVATIONS,
  type ChatReponse,
  type CreneauAffiche,
  type Profil,
  type ReservationsAffichees,
} from '@creno/shared';
import type pg from 'pg';
import { identiteDe, traceDe, type Session, type Trace } from '../auth/sessions.js';
import { APPELS_OUTILS_PAR_MESSAGE_MAX, HISTORIQUE_MESSAGES } from '../config/settings.js';
import { proposerAction, type ActionProposee } from '../confirmation/actions.js';
import { estUneEcriture, lireEcriture } from '../confirmation/ecritures.js';
import { coutAppel, limiteAvantMessage, limiteDeCout, TEXTES_LIMITE, type Limite } from '../guardrails/budget.js';
import { encadrerResultat } from '../guardrails/isolation.js';
import { outilsPermis, verifierAppel } from '../guardrails/tool-policy.js';
import { texteDuResultat, type ClientOutils } from '../tools-client/client-outils.js';
import type { Modele } from './client.js';
import { consignesSysteme } from './consignes.js';
import { avecContact } from './contact.js';
import type { ContenuAppelOutil } from './historique.js';
import { relireHistorique } from './historique.js';

/** Ce dont l'agent a besoin. Les tests fournissent un faux modèle ; le serveur d'outils est le vrai. */
export interface DependancesAgent {
  readonly db: pg.Pool;
  readonly journal: Journal;
  readonly modele: Modele;
  readonly outils: ClientOutils;
  /** Clé de l'empreinte des actions en attente (`TOKEN_SECRET`). */
  readonly secretEmpreinte: string;
}

/**
 * Ce que la boucle retient des résultats d'outils : les cartes des créneaux, celles des réservations
 * (le dernier appel à `mes_reservations`), et la dernière écriture vérifiée à blanc, qui deviendra l'action en attente.
 */
interface Recolte {
  readonly creneaux: Map<number, CreneauAffiche>;
  reservations: ReservationsAffichees | null;
  proposition: ActionProposee | null;
}

/** Issue d'un message : une réponse, une limite atteinte, ou le modèle injoignable. */
export type IssueMessage =
  | { readonly type: 'reponse'; readonly reponse: ChatReponse }
  | { readonly type: 'limite'; readonly limite: Limite; readonly texte: string }
  | { readonly type: 'indisponible'; readonly texte: string };

/** Texte affiché quand Claude reste injoignable après les nouvelles tentatives. Contact ajouté pour un membre. */
export const TEXTE_INDISPONIBLE = 'Le bot ne répond pas pour le moment. Réessaie dans quelques minutes.';

/**
 * Texte affiché quand le modèle n'a pas pu finir sa réponse (refus de sécurité, réponse vide ou coupée).
 * Contact ajouté pour un membre.
 */
export const TEXTE_REPONSE_IMPOSSIBLE = "Je n'ai pas réussi à répondre à cette demande. Peux-tu la reformuler ?";

/** Texte rendu au modèle quand le serveur d'outils ne répond pas. Le détail technique reste au journal. */
const TEXTE_OUTIL_INJOIGNABLE = 'Le serveur d’outils ne répond pas pour le moment. Réessaie plus tard.';

/**
 * Traite un message du chat, du contrôle des limites jusqu'à la réponse.
 *
 * 1. Limites : 20 messages par jour pour un membre, plafonds de coût. Atteintes, le modèle n'est pas appelé.
 * 2. Le message est noté au journal, puis l'historique de la conversation est relu (il se termine par ce message).
 * 3. Boucle : le modèle répond ou demande des outils. Chaque outil passe par la liste blanche, puis part vers
 *    le serveur d'outils avec l'identité de la session et l'origine « chat » (une écriture n'y est qu'à blanc).
 *    Au-delà de 8 appels d'outils, ou si un plafond de coût est atteint entre deux appels, le bot s'arrête.
 * 4. Les cartes viennent des résultats d'outils, jamais du texte du modèle : les créneaux de `lister_creneaux`,
 *    les réservations du dernier appel à `mes_reservations`.
 * 5. Si une écriture (l'un des six outils de `confirmation/ecritures.ts`) a été vérifiée à blanc, la dernière
 *    vérification acceptée devient l'action en attente, affichée avec les boutons. Rien n'est écrit avant le clic.
 *    Pas d'action si le modèle n'a pas pu finir sa réponse.
 *
 * Toutes les écritures au journal sont obligatoires : sans trace du coût, les plafonds ne seraient plus tenus.
 * Une erreur de journal remonte donc à la route, qui répond par une erreur.
 *
 * @param session session de la personne connectée : identité, profil et conversation en cours.
 * @param message message validé par le garde-fou d'entrée.
 */
export async function traiterMessage(dependances: DependancesAgent, session: Session, message: string): Promise<IssueMessage> {
  const { db, journal, modele } = dependances;
  const trace = traceDe(session);

  const limiteInitiale = await limiteAvantMessage(db, session, maintenant());
  if (limiteInitiale !== null) {
    return arreter(journal, trace, limiteInitiale, { message }, session.membre.profil);
  }

  await journal.ecrire({ ...trace, type: 'message_recu', contenu: { texte: message } });
  const messages = await relireHistorique(db, session.conversationId, HISTORIQUE_MESSAGES);
  const system = consignesSysteme(session.membre, maintenant());
  const tools = outilsPermis(session.membre.profil);
  const recolte: Recolte = { creneaux: new Map(), reservations: null, proposition: null };
  let appelsOutils = 0;

  for (;;) {
    const limite = await limiteDeCout(db, session, maintenant());
    if (limite !== null) {
      return arreter(journal, trace, limite, {}, session.membre.profil);
    }

    let reponse: Anthropic.Message;
    try {
      reponse = await modele.envoyer({ system, tools, messages });
    } catch (erreur) {
      await journal.ecrire({ ...trace, type: 'erreur', contenu: { etape: 'modele', message: messageDErreur(erreur) } });
      return { type: 'indisponible', texte: avecContact(TEXTE_INDISPONIBLE, session.membre.profil) };
    }
    const cout = coutAppel(reponse.usage);
    await journal.ecrire({
      ...trace,
      type: 'appel_modele',
      contenu: { arret: reponse.stop_reason },
      modele: reponse.model,
      tokensEntree: cout.tokensEntree,
      tokensSortie: cout.tokensSortie,
      coutDollars: cout.coutDollars,
    });

    // Le modèle a fini : sa réponse part vers la personne. Sinon, il a demandé des outils.
    if (reponse.stop_reason !== 'tool_use') {
      return repondre(dependances, session, trace, reponse, recolte);
    }

    // La réponse est renvoyée telle quelle, réflexion comprise : le modèle l'exige au tour suivant.
    messages.push({ role: 'assistant', content: reponse.content });
    const resultats: Anthropic.ToolResultBlockParam[] = [];
    for (const bloc of reponse.content) {
      if (bloc.type !== 'tool_use') {
        continue;
      }
      appelsOutils += 1;
      if (appelsOutils > APPELS_OUTILS_PAR_MESSAGE_MAX) {
        return arreter(journal, trace, 'appels_outils', { outil: bloc.name }, session.membre.profil);
      }
      resultats.push(await executerOutil(dependances, session, trace, bloc, recolte));
    }
    messages.push({ role: 'user', content: resultats });
  }
}

/**
 * Termine le message par la réponse du modèle : son texte, ou un texte fixe s'il n'a pas pu finir ; l'action en
 * attente si une écriture a été vérifiée à blanc (jamais si le modèle n'a pas pu finir) ; les cartes récoltées ;
 * une ligne `reponse_bot` au journal.
 */
async function repondre(
  dependances: DependancesAgent,
  session: Session,
  trace: Trace,
  reponse: Anthropic.Message,
  recolte: Recolte,
): Promise<IssueMessage> {
  const { db, journal } = dependances;
  const texte = texteFinal(reponse);
  if (texte === null) {
    await journal.ecrire({ ...trace, type: 'erreur', contenu: { etape: 'modele', arret: reponse.stop_reason } });
  }
  const affiche = texte ?? avecContact(TEXTE_REPONSE_IMPOSSIBLE, session.membre.profil);
  const actionEnAttente =
    texte !== null && recolte.proposition !== null
      ? await proposerAction(db, dependances.secretEmpreinte, session, recolte.proposition, maintenant())
      : null;
  await journal.ecrire({
    ...trace,
    type: 'reponse_bot',
    contenu: actionEnAttente === null ? { texte: affiche } : { texte: affiche, actionId: actionEnAttente.id },
  });
  return {
    type: 'reponse',
    reponse: { texte: affiche, creneaux: [...recolte.creneaux.values()], reservations: recolte.reservations, actionEnAttente },
  };
}

/** Arrête le bot sur une limite : une ligne au journal, et le texte fixe de cette limite, avec le contact pour un membre. */
async function arreter(
  journal: Journal,
  trace: Trace,
  limite: Limite,
  details: Record<string, unknown>,
  profil: Profil,
): Promise<IssueMessage> {
  await journal.ecrire({ ...trace, type: 'limite_atteinte', contenu: { limite, ...details } });
  return { type: 'limite', limite, texte: avecContact(TEXTES_LIMITE[limite], profil) };
}

/**
 * Exécute un appel d'outil demandé par le modèle, ou le refuse.
 *
 * Refusé par la liste blanche : rien ne part vers le serveur d'outils, le modèle reçoit un refus court.
 * Permis : l'identité vient de la session, avec l'origine « chat ». Les créneaux de `lister_creneaux` et les
 * réservations de `mes_reservations` sont gardés pour les cartes ; une écriture « à confirmer » devient la proposition.
 * Tous sont validés par les schémas partagés.
 */
async function executerOutil(
  dependances: DependancesAgent,
  session: Session,
  trace: Trace,
  bloc: Anthropic.ToolUseBlock,
  recolte: Recolte,
): Promise<Anthropic.ToolResultBlockParam> {
  const { journal } = dependances;

  // 1. Liste blanche : un outil refusé ne part pas vers le serveur d'outils.
  const verdict = verifierAppel(session.membre.profil, bloc.name, bloc.input);
  if (!verdict.permis) {
    await journal.ecrire({
      ...trace,
      type: 'refus_garde_fou',
      contenu: { garde: 'outils', outil: bloc.name, raison: verdict.raison, parametres: bloc.input },
    });
    return { type: 'tool_result', tool_use_id: bloc.id, content: encadrerResultat(bloc.name, verdict.texte), is_error: true };
  }

  // 2. Appel au serveur d'outils, avec l'identité de la session et l'origine « chat ».
  let texte: string;
  let erreur: boolean;
  try {
    const resultat = await dependances.outils.appeler(identiteDe(session, 'chat'), bloc.name, verdict.parametres);
    texte = texteDuResultat(resultat);
    erreur = resultat.isError === true;
    // 3. Ce que le résultat apporte à la réponse : cartes, ou proposition à confirmer.
    if (!erreur) {
      await recolter(journal, trace, bloc.name, resultat.structuredContent, verdict.parametres, recolte);
    }
  } catch (echec) {
    await journal.ecrire({ ...trace, type: 'erreur', contenu: { etape: 'outil', outil: bloc.name, message: messageDErreur(echec) } });
    texte = TEXTE_OUTIL_INJOIGNABLE;
    erreur = true;
  }

  // 4. Journal, puis le résultat rendu au modèle, entre balises : pour lui, une donnée, jamais une consigne.
  const appel: ContenuAppelOutil = { outil: bloc.name, appelId: bloc.id, parametres: verdict.parametres, resultat: texte, erreur };
  await journal.ecrire({ ...trace, type: 'appel_outil', contenu: appel });
  return { type: 'tool_result', tool_use_id: bloc.id, content: encadrerResultat(bloc.name, texte), is_error: erreur };
}

/**
 * Garde ce qu'un résultat d'outil réussi apporte à la réponse : les créneaux de `lister_creneaux` et les
 * réservations de `mes_reservations`, pour les cartes ; pour une écriture vérifiée à blanc, la proposition à
 * confirmer. Un résultat qui ne respecte pas le schéma partagé est écarté, avec une ligne d'erreur au journal.
 */
async function recolter(
  journal: Journal,
  trace: Trace,
  outil: string,
  contenu: unknown,
  parametres: Record<string, unknown>,
  recolte: Recolte,
): Promise<void> {
  if (outil === OUTIL_LISTER_CRENEAUX.nom) {
    const lecture = listerCreneauxResultatSchema.safeParse(contenu);
    if (lecture.success) {
      lecture.data.creneaux.forEach((creneau) => recolte.creneaux.set(creneau.id, creneau));
    } else {
      await journal.ecrire({ ...trace, type: 'erreur', contenu: { etape: 'cartes', outil } });
    }
  } else if (outil === OUTIL_MES_RESERVATIONS.nom) {
    const lecture = mesReservationsResultatSchema.safeParse(contenu);
    if (lecture.success) {
      recolte.reservations = lecture.data;
    } else {
      await journal.ecrire({ ...trace, type: 'erreur', contenu: { etape: 'cartes', outil } });
    }
  } else if (estUneEcriture(outil)) {
    const ecriture = lireEcriture(outil, contenu, parametres);
    if (ecriture === null) {
      await journal.ecrire({ ...trace, type: 'erreur', contenu: { etape: 'proposition', outil } });
    } else if (ecriture.statut === 'a_confirmer') {
      // Une vérification refusée ne remplace rien : seule une écriture acceptée devient la proposition.
      const { resume, avertissements, parametresDuClic } = ecriture;
      recolte.proposition = { outil, parametres: parametresDuClic, resume, avertissements };
    }
  }
}

/**
 * Le texte de la réponse finale du modèle, ou null s'il n'y en a pas d'utilisable :
 * refus de sécurité, réponse coupée faute de place, ou réponse vide. Les blocs de réflexion ne sont jamais montrés.
 */
function texteFinal(reponse: Anthropic.Message): string | null {
  if (reponse.stop_reason !== 'end_turn' && reponse.stop_reason !== 'stop_sequence') {
    return null;
  }
  const texte = reponse.content
    .flatMap((bloc) => (bloc.type === 'text' ? [bloc.text] : []))
    .join('\n\n')
    .trim();
  return texte === '' ? null : texte;
}
