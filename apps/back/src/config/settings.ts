/**
 * Réglages du back (SPEC.md, « Règles à ne jamais enfreindre », n° 9) : aucune limite écrite en dur ailleurs.
 * Le back grandira à la sous-étape 1.8 ; pour l'instant, la seule règle utile est celle du mot de passe.
 */

/** Longueur minimale d'un mot de passe (SPEC.md, « Garde-fous retenus », Connexion). */
export const LONGUEUR_MIN_MOT_DE_PASSE = 12;

/** Durée d'une session, comptée depuis la connexion, même si la personne reste active (SPEC.md, « Garde-fous retenus », Session). */
export const DUREE_SESSION_HEURES = 8;

/** Échecs de connexion de suite qui bloquent le compte (SPEC.md, « Garde-fous retenus », Connexion). */
export const ECHECS_AVANT_BLOCAGE = 5;

/** Durée du blocage après trop d'échecs. À la fin, le compteur repart de zéro. */
export const DUREE_BLOCAGE_MINUTES = 15;
