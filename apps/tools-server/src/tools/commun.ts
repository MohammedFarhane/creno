/**
 * Outillage commun aux outils MCP : ce dont ils dépendent, la forme de leurs réponses,
 * la vérification du profil et la protection contre les erreurs techniques.
 */
import type { CallToolResult } from '@modelcontextprotocol/server';
import type { Identite, Journal } from '@creno/server-kit';
import type { Profil } from '@creno/shared';
import type pg from 'pg';
import type { SourceMeteo } from '../weather/memoire.js';

/** Ce dont les outils ont besoin. Les tests en fournissent d'autres : base de test, météo simulée. */
export interface Dependances {
  readonly db: pg.Pool;
  readonly meteo: SourceMeteo;
  readonly journal: Journal;
}

/**
 * Réponse d'un outil : les données vérifiées (`structuredContent`) et leur copie en texte,
 * que le back transmettra au modèle entre balises.
 */
export function resultat(donnees: Record<string, unknown>): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(donnees) }], structuredContent: donnees };
}

/** Refus avant toute règle métier : profil interdit, période invalide, erreur technique. */
export function refus(message: string): CallToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

/**
 * Vérifie que le profil du jeton a droit à l'outil. Chaque outil le vérifie lui-même,
 * même si le back ne propose déjà au modèle que les outils de ce profil (SPEC.md, « Outils »).
 * @returns un refus à renvoyer tel quel, ou null si le profil est permis.
 */
export async function verifierProfil(
  outil: string,
  identite: Identite,
  profilsPermis: readonly Profil[],
  dependances: Dependances,
): Promise<CallToolResult | null> {
  if (profilsPermis.includes(identite.profil)) {
    return null;
  }
  await journaliser(dependances, identite, 'refus_garde_fou', { garde: 'profil', outil, profil: identite.profil });
  return refus(`L'outil ${outil} n'est pas permis pour ce profil.`);
}

/**
 * Exécute un outil en le protégeant : une erreur technique (base injoignable…) est écrite au journal,
 * et le modèle reçoit un message court, sans détail technique qu'il pourrait répéter.
 */
export async function proteger(
  outil: string,
  identite: Identite,
  dependances: Dependances,
  travail: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
  try {
    return await travail();
  } catch (erreur) {
    await journaliser(dependances, identite, 'erreur', {
      outil,
      message: erreur instanceof Error ? erreur.message : String(erreur),
    });
    return refus('Erreur technique du serveur d’outils. Réessayez dans un moment.');
  }
}

/**
 * Écrit une ligne au journal. Le serveur d'outils ne connaît pas la conversation (elle n'est pas dans
 * le jeton) : le back journalise de son côté l'appel avec sa conversation.
 * Si le journal lui-même échoue, l'erreur part dans la sortie d'erreur du conteneur : jamais en silence.
 */
export async function journaliser(
  dependances: Dependances,
  identite: Identite,
  type: 'refus_garde_fou' | 'erreur',
  contenu: Record<string, unknown>,
): Promise<void> {
  await dependances.journal
    .ecrire({ type, conversationId: null, membreId: identite.membreId, contenu })
    .catch((echec: unknown) => console.error('Journal indisponible :', echec));
}
