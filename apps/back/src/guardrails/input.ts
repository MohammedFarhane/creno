/**
 * Garde-fou d'entrée : le message reçu du navigateur, avant tout appel au modèle.
 * Longueur maximale de 1 000 caractères, aucune clé en trop (SPEC.md, « Gestion des erreurs et limites d'exécution »).
 */
import { chatDemandeSchema, MESSAGE_MAX_CARACTERES } from '@creno/shared';

/** Raisons d'un refus, pour le journal. */
export type RaisonRefusEntree = 'vide' | 'trop_long' | 'invalide';

export type LectureMessage =
  | { readonly accepte: true; readonly message: string }
  | { readonly accepte: false; readonly raison: RaisonRefusEntree; readonly texte: string };

/**
 * Lit le corps de `POST /api/chat`. Un message refusé n'atteint jamais le modèle et ne coûte rien.
 *
 * @param corps corps JSON de la requête, tel que reçu.
 * @returns le message, sans les espaces autour, ou la raison du refus et un texte à afficher.
 */
export function lireMessage(corps: unknown): LectureMessage {
  const lecture = chatDemandeSchema.safeParse(corps);
  if (lecture.success) {
    return { accepte: true, message: lecture.data.message };
  }
  const brut = (corps as { message?: unknown } | null)?.message;
  if (typeof brut === 'string' && Object.keys(corps as object).length === 1) {
    if (brut.trim().length > MESSAGE_MAX_CARACTERES) {
      return { accepte: false, raison: 'trop_long', texte: `Ton message dépasse ${MESSAGE_MAX_CARACTERES} caractères. Raccourcis-le, s'il te plaît.` };
    }
    if (brut.trim().length === 0) {
      return { accepte: false, raison: 'vide', texte: 'Ton message est vide.' };
    }
  }
  return { accepte: false, raison: 'invalide', texte: 'Demande invalide.' };
}
