/**
 * Budget du chat (SPEC.md, « Gestion des erreurs et limites d'exécution » et « Coût estimé ») :
 * coût de chaque appel au modèle, plafonds de coût par conversation et par jour, 20 messages par jour pour un membre.
 * Tout se lit dans la table `journal`. Les textes affichés quand une limite est atteinte sont écrits ici, par le code.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { ajouterJours, debutDuJourBruxelles, jourBruxelles } from '@creno/server-kit';
import type pg from 'pg';
import type { Session } from '../auth/sessions.js';
import {
  APPELS_OUTILS_PAR_MESSAGE_MAX,
  MESSAGES_PAR_JOUR_MEMBRE,
  PLAFOND_CONVERSATION_DOLLARS,
  PLAFOND_JOUR_DOLLARS,
  TARIFS_MODELE,
} from '../config/settings.js';
import * as requetes from '../db/requetes.js';

/** Tokens et coût d'un appel au modèle, tels qu'ils sont écrits au journal. */
export interface CoutAppel {
  readonly tokensEntree: number;
  readonly tokensSortie: number;
  readonly coutDollars: number;
}

/**
 * Coût d'un appel au modèle, d'après les tokens comptés par l'API.
 *
 * Les tokens lus ou écrits dans le cache comptent comme des tokens d'entrée au plein tarif : le coût est
 * légèrement surestimé si un jour le cache sert, jamais sous-estimé, ce qui est le bon côté pour un plafond.
 * Au-delà de 100 000 tokens en entrée, toute la demande passe au tarif « long » (SPEC.md, « Modèle »).
 */
export function coutAppel(
  usage: Pick<Anthropic.Usage, 'input_tokens' | 'output_tokens' | 'cache_creation_input_tokens' | 'cache_read_input_tokens'>,
): CoutAppel {
  const tokensEntree = usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
  const tokensSortie = usage.output_tokens;
  const tarif = tokensEntree > TARIFS_MODELE.seuilTokensEntree ? TARIFS_MODELE.long : TARIFS_MODELE.normal;
  // Les tarifs sont donnés par million de tokens.
  const dollars = (tokensEntree * tarif.entree + tokensSortie * tarif.sortie) / 1_000_000;
  return { tokensEntree, tokensSortie, coutDollars: arrondirDollars(dollars) };
}

/**
 * Arrondit un montant à six décimales, comme la colonne `cout_dollars` du journal. Additionner des nombres à
 * virgule laisse des restes (0,1 + 0,2 = 0,30000000000000004) : l'arrondi les efface.
 */
export function arrondirDollars(dollars: number): number {
  return Math.round(dollars * 1_000_000) / 1_000_000;
}

/** Limites qui arrêtent le bot (SPEC.md, « Gestion des erreurs et limites d'exécution »). */
export type Limite = 'messages_du_jour' | 'cout_conversation' | 'cout_du_jour' | 'appels_outils';

/**
 * Texte affiché pour chaque limite, écrit par le code. Le contact de repli est ajouté
 * pour un membre seulement, par `avecContact` (agent/contact.ts).
 */
export const TEXTES_LIMITE: Record<Limite, string> = {
  messages_du_jour: `Tu as atteint la limite de ${MESSAGES_PAR_JOUR_MEMBRE} messages pour aujourd'hui : le chat se rouvre demain.`,
  cout_conversation: 'Cette conversation a atteint sa limite. Clique sur « Nouvelle conversation » pour continuer.',
  cout_du_jour: "Le bot a atteint sa limite pour aujourd'hui. Réessaie demain.",
  appels_outils:
    `Ta demande m'a demandé plus de ${APPELS_OUTILS_PAR_MESSAGE_MAX} recherches d'un coup : je m'arrête là. ` +
    'Peux-tu la découper en demandes plus simples ?',
};

/** Début et fin du jour de Bruxelles qui contient cet instant : un jour va de minuit à minuit. */
function journeeDe(instant: Date): { debut: Date; fin: Date } {
  const jour = jourBruxelles(instant);
  return { debut: debutDuJourBruxelles(jour), fin: debutDuJourBruxelles(ajouterJours(jour, 1)) };
}

/**
 * Coût du jour de Bruxelles qui contient cet instant, pour les conversations des membres seulement :
 * le chiffre que surveille le plafond journalier. La page « Coûts » du responsable affiche ce même chiffre.
 */
export async function coutDuJourDesMembres(db: pg.Pool, instant: Date): Promise<number> {
  const { debut, fin } = journeeDe(instant);
  return requetes.coutDesMembres(db, debut, fin);
}

/**
 * Plafonds de coût, vérifiés avant chaque appel au modèle :
 * 0,10 $ par conversation pour tous ; 2 $ par jour pour l'ensemble des conversations des membres.
 * Le responsable n'entre pas dans le plafond du jour et n'est pas arrêté par lui.
 *
 * Un appel commencé sous le plafond va jusqu'au bout : le total peut dépasser le plafond du coût d'un appel,
 * moins d'un millième de dollar avec Haiku.
 *
 * @returns la limite atteinte, ou null.
 */
export async function limiteDeCout(db: pg.Pool, session: Session, instant: Date): Promise<Limite | null> {
  if ((await requetes.coutDeLaConversation(db, session.conversationId)) >= PLAFOND_CONVERSATION_DOLLARS) {
    return 'cout_conversation';
  }
  if (session.membre.profil === 'membre' && (await coutDuJourDesMembres(db, instant)) >= PLAFOND_JOUR_DOLLARS) {
    return 'cout_du_jour';
  }
  return null;
}

/**
 * Limites vérifiées à l'arrivée d'un message, avant qu'il soit enregistré :
 * 20 messages par jour pour un membre (le 21e est bloqué), puis les plafonds de coût.
 * Le responsable n'a pas de limite de messages.
 *
 * @returns la limite atteinte, ou null.
 */
export async function limiteAvantMessage(db: pg.Pool, session: Session, instant: Date): Promise<Limite | null> {
  if (session.membre.profil === 'membre') {
    const { debut, fin } = journeeDe(instant);
    if ((await requetes.compterMessagesRecus(db, session.membre.id, debut, fin)) >= MESSAGES_PAR_JOUR_MEMBRE) {
      return 'messages_du_jour';
    }
  }
  return limiteDeCout(db, session, instant);
}
