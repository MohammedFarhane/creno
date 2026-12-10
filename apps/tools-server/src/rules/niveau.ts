/**
 * Règle métier : le niveau requis est un minimum ; le responsable n'est pas concerné.
 * SPEC.md, « Règles métier », Réserver : débutant < intermédiaire < professionnel.
 */
import type { Niveau, Profil } from '@creno/shared';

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

/**
 * Dit si une personne peut réserver une séance de ce niveau.
 * Le responsable encadre le club et n'a pas de niveau : il réserve tout créneau, quel que soit
 * le niveau requis (décision du 10 décembre 2026). Un membre sans niveau ne réserve rien.
 *
 * @param personne profil et niveau, lus en base.
 * @param niveauRequis niveau minimum de la séance.
 */
export function niveauPermis(personne: { readonly profil: Profil; readonly niveau: Niveau | null }, niveauRequis: Niveau): boolean {
  if (personne.profil === 'responsable') {
    return true;
  }
  return personne.niveau !== null && niveauSuffisant(personne.niveau, niveauRequis);
}
