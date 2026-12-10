/**
 * Règle métier : le niveau requis est un minimum.
 * SPEC.md, « Règles métier », Réserver : débutant < intermédiaire < professionnel.
 */
import type { Niveau } from '@creno/shared';

/** Rang de chaque niveau, écrit en toutes lettres pour ne pas dépendre de l'ordre d'une liste. */
const RANG: Record<Niveau, number> = {
  debutant: 1,
  intermediaire: 2,
  professionnel: 3,
};

/**
 * Dit si un membre a le niveau suffisant pour une séance.
 * Un membre peut toujours réserver une séance d'un niveau inférieur au sien.
 *
 * @param niveauMembre niveau fixé par le responsable.
 * @param niveauRequis niveau minimum de la séance.
 */
export function niveauSuffisant(niveauMembre: Niveau, niveauRequis: Niveau): boolean {
  return RANG[niveauMembre] >= RANG[niveauRequis];
}
