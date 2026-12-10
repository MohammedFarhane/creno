/**
 * Empreinte d'une action en attente (SPEC.md, « Validation humaine ») : la confirmation porte sur les paramètres
 * exacts affichés. L'empreinte est calculée à la proposition et recalculée au clic : si l'action a changé
 * entre-temps, elle est caduque.
 */
import { createHmac } from 'node:crypto';

/** Ce qui définit une action : qui, dans quelle conversation, quel outil, avec quels paramètres. */
export interface ContenuAction {
  readonly membreId: number;
  readonly conversationId: string;
  readonly outil: string;
  readonly parametres: Record<string, unknown>;
}

/**
 * Étiquette propre à cet usage. La même clé signe aussi les jetons du serveur d'outils :
 * l'étiquette empêche qu'une empreinte d'action serve ailleurs, et inversement.
 */
const ETIQUETTE = 'creno:action-en-attente:v1';

/**
 * Calcule l'empreinte d'une action : un HMAC-SHA256, c'est-à-dire une empreinte calculée avec une clé secrète.
 * Sans la clé, qui peut modifier la table des actions ne peut pas fabriquer l'empreinte de paramètres changés.
 *
 * @param secret la clé : `TOKEN_SECRET`, qui vit dans `.env`.
 * @returns l'empreinte en hexadécimal (64 caractères).
 */
export function empreinteAction(action: ContenuAction, secret: string): string {
  return createHmac('sha256', secret).update(`${ETIQUETTE}\n${texteStable(action)}`).digest('hex');
}

/** Vrai si l'empreinte correspond encore à l'action. */
export function empreinteValide(action: ContenuAction, empreinte: string, secret: string): boolean {
  return empreinteAction(action, secret) === empreinte;
}

/**
 * JSON aux clés triées, à toute profondeur. Nécessaire : PostgreSQL range les clés d'une colonne `jsonb`
 * dans son propre ordre. Sans ce tri, les paramètres relus en base ne donneraient plus la même empreinte.
 */
function texteStable(valeur: unknown): string {
  if (Array.isArray(valeur)) {
    return `[${valeur.map(texteStable).join(',')}]`;
  }
  if (valeur !== null && typeof valeur === 'object') {
    const objet = valeur as Record<string, unknown>;
    const paires = Object.keys(objet)
      .sort()
      .map((cle) => `${JSON.stringify(cle)}:${texteStable(objet[cle])}`);
    return `{${paires.join(',')}}`;
  }
  return JSON.stringify(valeur);
}
