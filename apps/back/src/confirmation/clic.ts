/**
 * Clic sur « Confirmer » ou « Annuler » (SPEC.md, « Validation humaine » et « Architecture », point 5).
 * Seul ce clic peut faire écrire le serveur d'outils : le code revérifie l'action, puis appelle l'outil avec
 * l'origine « confirmation ». Le texte affiché est écrit par le code, sans appel au modèle.
 */
import type { CallToolResult } from '@modelcontextprotocol/client';
import type { Journal } from '@creno/server-kit';
import type { ConfirmationDemande, ConfirmationReponse } from '@creno/shared';
import type pg from 'pg';
import type { Session } from '../auth/sessions.js';
import { avecContact } from '../agent/contact.js';
import { DUREE_ACTION_EN_ATTENTE_MINUTES } from '../config/settings.js';
import * as requetes from '../db/requetes.js';
import { verifierAppel } from '../guardrails/tool-policy.js';
import { texteDuResultat, type ClientOutils } from '../tools-client/client-outils.js';
import { empreinteValide } from './empreinte.js';
import { estUneEcriture, lireEcriture } from './ecritures.js';

/** Ce dont le clic a besoin. */
export interface DependancesClic {
  readonly db: pg.Pool;
  readonly journal: Journal;
  readonly outils: ClientOutils;
  /** Clé de l'empreinte des actions (`TOKEN_SECRET`). */
  readonly secretEmpreinte: string;
}

/**
 * Issue d'un clic : une réponse (effectué, abandonné ou refusé), une action inconnue de cette personne,
 * ou le serveur d'outils injoignable (l'action reste en attente : un nouveau clic est possible).
 */
export type IssueClic =
  | { readonly type: 'reponse'; readonly reponse: ConfirmationReponse }
  | { readonly type: 'inconnue' }
  | { readonly type: 'indisponible'; readonly texte: string };

/** Textes affichés après un clic. Tous écrits par le code ; le contact est ajouté à `indisponible` pour un membre seulement. */
export const TEXTES_CLIC = {
  abandonnee: 'D’accord, je laisse tomber : rien n’a été fait.',
  expiree:
    `Cette proposition a expiré : elle restait valable ${DUREE_ACTION_EN_ATTENTE_MINUTES} minutes. ` +
    'Rien n’a été fait. Redemande-la au bot si tu le souhaites toujours.',
  remplacee: 'Cette proposition a été remplacée par une plus récente. Rien n’a été fait avec celle-ci.',
  dejaTraitee: 'Cette proposition a déjà été traitée.',
  modifiee: 'Cette proposition a changé depuis son affichage. Rien n’a été fait. Redemande-la au bot.',
  interdite: 'Cette action n’est pas permise pour ton profil. Rien n’a été fait.',
  echec: 'L’action n’a pas pu être faite. Rien n’a été écrit.',
  indisponible:
    'Le service de réservation ne répond pas. Réessaie de cliquer dans un instant : la proposition reste valable ' +
    `${DUREE_ACTION_EN_ATTENTE_MINUTES} minutes.`,
} as const;

/** Ce qui accompagne chaque ligne du journal d'un clic. */
interface Trace {
  readonly conversationId: string;
  readonly membreId: number;
}

/**
 * Traite un clic, dans cet ordre :
 *
 * 1. L'action doit appartenir à la personne de la session et à sa conversation en cours. Sinon : inconnue.
 * 2. Elle doit être encore en attente et dans son délai de 10 minutes.
 * 3. « Annuler » : elle passe en « abandonnée », rien n'est écrit.
 * 4. « Confirmer » : empreinte recalculée, liste blanche de l'outil pour ce profil, puis passage en « confirmée »
 *    par une seule requête (de deux clics simultanés, un seul passe). Ensuite seulement, l'outil est appelé
 *    avec l'origine « confirmation » : le serveur d'outils revérifie toutes les règles et écrit.
 *
 * Chaque clic laisse une ligne `clic_bouton` au journal. Le texte affiché est aussi noté comme réponse du bot :
 * au message suivant, le bot sait ce qui a été fait.
 *
 * @param instant l'heure du clic, lue par l'appelant sur l'horloge unique.
 */
export async function traiterClic(
  dependances: DependancesClic,
  session: Session,
  demande: ConfirmationDemande,
  instant: Date,
): Promise<IssueClic> {
  const { db, journal } = dependances;
  const trace: Trace = { conversationId: session.conversationId, membreId: session.membre.id };
  const action = await requetes.lireAction(db, demande.actionId);
  if (action === undefined || action.membreId !== session.membre.id || action.conversationId !== session.conversationId) {
    await journal.ecrire({
      ...trace,
      type: 'refus_garde_fou',
      contenu: { garde: 'confirmation', raison: 'action_inconnue', actionId: demande.actionId },
    });
    return { type: 'inconnue' };
  }

  if (action.statut !== 'en_attente') {
    const texte = action.statut === 'expiree' ? TEXTES_CLIC.expiree : action.statut === 'remplacee' ? TEXTES_CLIC.remplacee : TEXTES_CLIC.dejaTraitee;
    return conclure(journal, trace, demande, 'refuse', action.statut, texte);
  }
  if (action.expireA <= instant) {
    await requetes.changerStatutAction(db, action.id, 'en_attente', 'expiree');
    return conclure(journal, trace, demande, 'refuse', 'expiree', TEXTES_CLIC.expiree);
  }
  if (demande.decision === 'annuler') {
    return (await requetes.changerStatutAction(db, action.id, 'en_attente', 'abandonnee'))
      ? conclure(journal, trace, demande, 'abandonne', 'abandonnee', TEXTES_CLIC.abandonnee)
      : conclure(journal, trace, demande, 'refuse', 'deja_traitee', TEXTES_CLIC.dejaTraitee);
  }
  return confirmer(dependances, session, action, trace, demande);
}

/** Suite de « Confirmer », une fois l'action reconnue, en attente et dans son délai. */
async function confirmer(
  dependances: DependancesClic,
  session: Session,
  action: requetes.ActionLue,
  trace: Trace,
  demande: ConfirmationDemande,
): Promise<IssueClic> {
  const { db, journal } = dependances;
  const contenu = { membreId: action.membreId, conversationId: action.conversationId, outil: action.outil, parametres: action.parametres };
  if (!empreinteValide(contenu, action.empreinte, dependances.secretEmpreinte)) {
    await requetes.changerStatutAction(db, action.id, 'en_attente', 'refusee');
    await journal.ecrire({ ...trace, type: 'refus_garde_fou', contenu: { garde: 'confirmation', raison: 'empreinte', actionId: action.id } });
    return conclure(journal, trace, demande, 'refuse', 'empreinte', TEXTES_CLIC.modifiee);
  }

  // Seuls les outils qui écrivent passent par le bouton. Ils doivent en plus rester permis pour ce profil,
  // avec des paramètres valides pour lui : un membre ne rejoue jamais un `membreViseId`.
  const verdict = verifierAppel(session.membre.profil, action.outil, action.parametres);
  if (!verdict.permis || !estUneEcriture(action.outil)) {
    await requetes.changerStatutAction(db, action.id, 'en_attente', 'refusee');
    const raison = verdict.permis ? 'outil_sans_confirmation' : verdict.raison;
    await journal.ecrire({ ...trace, type: 'refus_garde_fou', contenu: { garde: 'confirmation', raison, actionId: action.id } });
    return conclure(journal, trace, demande, 'refuse', raison, TEXTES_CLIC.interdite);
  }

  if (!(await requetes.changerStatutAction(db, action.id, 'en_attente', 'confirmee'))) {
    return conclure(journal, trace, demande, 'refuse', 'deja_traitee', TEXTES_CLIC.dejaTraitee);
  }

  const identite = { membreId: session.membre.id, profil: session.membre.profil, origine: 'confirmation' } as const;
  let resultat: CallToolResult;
  try {
    resultat = await dependances.outils.appeler(identite, action.outil, verdict.parametres);
  } catch (echec) {
    // Rien ne dit que l'écriture a échoué : l'action redevient en attente, et un nouveau clic la retente.
    // Si l'écriture avait eu lieu, le serveur d'outils refusera la seconde (« déjà réservé ») : jamais de doublon.
    await requetes.changerStatutAction(db, action.id, 'confirmee', 'en_attente');
    const message = echec instanceof Error ? echec.message : String(echec);
    await journal.ecrire({ ...trace, type: 'erreur', contenu: { etape: 'outil', origine: 'confirmation', actionId: action.id, message } });
    await journal.ecrire({
      ...trace,
      type: 'clic_bouton',
      contenu: { actionId: action.id, decision: demande.decision, resultat: 'indisponible', raison: 'outil_injoignable' },
    });
    return { type: 'indisponible', texte: avecContact(TEXTES_CLIC.indisponible, session.membre.profil) };
  }

  const texteOutil = texteDuResultat(resultat);
  const erreur = resultat.isError === true;
  // Sans `appelId` : cet appel n'a pas été demandé par le modèle, l'historique ne le lui rejoue pas.
  await journal.ecrire({
    ...trace,
    type: 'appel_outil',
    contenu: { origine: 'confirmation', actionId: action.id, outil: action.outil, parametres: verdict.parametres, resultat: texteOutil, erreur },
  });

  const lecture = erreur ? null : lireEcriture(action.outil, resultat.structuredContent, verdict.parametres);
  if (lecture?.statut === 'ecrite') {
    // Le résumé du serveur, puis ses avertissements : par exemple un e-mail qui n'a pas pu partir.
    return conclure(journal, trace, demande, 'effectue', lecture.statutOutil, [lecture.resume, ...lecture.avertissements].join('\n'));
  }
  await requetes.changerStatutAction(db, action.id, 'confirmee', 'refusee');
  if (lecture?.statut === 'refusee') {
    // Une règle n'est plus respectée (place prise, séance passée sous les 24 h…) : l'explication vient du serveur d'outils.
    return conclure(journal, trace, demande, 'refuse', lecture.raisonRefus ?? 'refusee', lecture.texteRefus);
  }
  await journal.ecrire({ ...trace, type: 'erreur', contenu: { etape: 'confirmation', actionId: action.id, outil: action.outil } });
  return conclure(journal, trace, demande, 'refuse', 'resultat_inattendu', TEXTES_CLIC.echec);
}

/**
 * Termine un clic : une ligne `clic_bouton` au journal, puis le texte affiché, noté comme réponse du bot
 * pour qu'il entre dans l'historique de la conversation (SPEC.md, « Architecture », point 5).
 */
async function conclure(
  journal: Journal,
  trace: Trace,
  demande: ConfirmationDemande,
  resultat: ConfirmationReponse['resultat'],
  raison: string,
  texte: string,
): Promise<IssueClic> {
  await journal.ecrire({ ...trace, type: 'clic_bouton', contenu: { actionId: demande.actionId, decision: demande.decision, resultat, raison } });
  await journal.ecrire({ ...trace, type: 'reponse_bot', contenu: { texte, origine: 'confirmation', actionId: demande.actionId } });
  return { type: 'reponse', reponse: { resultat, texte } };
}
