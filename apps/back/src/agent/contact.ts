/**
 * Contact de repli ajouté aux textes écrits par le code : limites atteintes, bot ou service indisponible.
 * Il est donné aux membres seulement : le responsable est lui-même ce contact (SPEC.md, « Validation humaine »,
 * décision du 10 décembre 2026).
 */
import type { Profil } from '@creno/shared';
import { TELEPHONE_RESPONSABLE } from '../config/settings.js';

/** La phrase de contact, la même pour tous les textes. Le numéro vient des réglages. */
export const PHRASE_CONTACT = `Si c'est urgent, joins le responsable du club au ${TELEPHONE_RESPONSABLE}.`;

/**
 * Ajoute le contact de repli à un texte écrit par le code, pour un membre seulement.
 *
 * @param texte le texte fixe, sans contact.
 * @param profil le profil de la personne de la session.
 * @returns le texte suivi du contact pour un membre ; le texte seul pour le responsable.
 */
export function avecContact(texte: string, profil: Profil): string {
  return profil === 'responsable' ? texte : `${texte} ${PHRASE_CONTACT}`;
}
