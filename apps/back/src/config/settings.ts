/**
 * Réglages du back (SPEC.md, « Règles à ne jamais enfreindre », n° 9) : aucune limite écrite en dur ailleurs.
 * Connexion et sessions, appels à Claude, limites du chat, coûts, et numéro du responsable.
 */

/** Longueur minimale d'un mot de passe (SPEC.md, « Garde-fous retenus », Connexion). */
export const LONGUEUR_MIN_MOT_DE_PASSE = 12;

/** Durée d'une session, comptée depuis la connexion, même si la personne reste active (SPEC.md, « Garde-fous retenus », Session). */
export const DUREE_SESSION_HEURES = 8;

/** Échecs de connexion de suite qui bloquent le compte (SPEC.md, « Garde-fous retenus », Connexion). */
export const ECHECS_AVANT_BLOCAGE = 5;

/** Durée du blocage après trop d'échecs. À la fin, le compteur repart de zéro. */
export const DUREE_BLOCAGE_MINUTES = 15;

// --- Contact ------------------------------------------------------------------

/**
 * Numéro du responsable, seul contact que le bot donne (SPEC.md, « Le bot » et « Interdits », n° 10).
 * Il n'est écrit nulle part ailleurs (CLAUDE.md, règle n° 9).
 */
export const TELEPHONE_RESPONSABLE = '04/2683957';

// --- Modèle (SPEC.md, « Choix technique », Modèle) -----------------------------

/** Identifiant exact du modèle, sans suffixe de date. */
export const MODELE = 'claude-haiku-5-5';

/**
 * Effort de réflexion du modèle. « medium » est la valeur par défaut de Haiku 5.5 : la réflexion reste courte
 * et peu coûteuse, et le modèle suit mieux ses consignes qu'en « low ». Le jeu de tests de référence, qui aurait servi à l'ajuster, n'a pas été construit.
 */
export const EFFORT_MODELE = 'medium';

/** Tokens de sortie au plus par appel, réflexion comprise. Une réponse du bot en utilise quelques centaines. */
export const MAX_TOKENS_REPONSE = 4096;

/**
 * Tarifs de Haiku 5.5 en dollars par million de tokens (vérifiés le 9 décembre 2026).
 * Au-delà de 100 000 tokens en entrée, la demande entière passe au tarif « long ».
 */
export const TARIFS_MODELE = {
  seuilTokensEntree: 100_000,
  normal: { entree: 0.1, sortie: 0.5 },
  long: { entree: 0.5, sortie: 2.5 },
} as const;

/** Délai maximal d'un appel à Claude (SPEC.md, « Gestion des erreurs », décision du 10 décembre 2026). */
export const DELAI_APPEL_CLAUDE_SECONDES = 30;

/** Appels à Claude au total pour une demande : un essai, puis deux nouvelles tentatives après un échec passager. */
export const APPELS_CLAUDE_MAX = 3;

/**
 * Attente maximale pour une demande à Claude, nouvelles tentatives comprises : 3 appels de 30 s et les pauses
 * entre eux. Sans elle, un service surchargé qui demande d'attendre une minute avant de réessayer
 * (en-tête `retry-after`) ferait dépasser « environ 1 min 30 » promis par la SPEC.
 */
export const ATTENTE_MAX_CLAUDE_SECONDES = 95;

// --- Limites du chat (SPEC.md, « Gestion des erreurs et limites d'exécution ») ---

/** Taille maximale du corps d'une requête envoyée au back : un message de 1 000 caractères y tient largement. */
export const TAILLE_MAX_REQUETE = '10kb';

/** Appels d'outils au plus pour un message. Au-delà, le bot s'arrête avec un message clair. */
export const APPELS_OUTILS_PAR_MESSAGE_MAX = 8;

/** Messages par jour (minuit à minuit, heure de Bruxelles) pour un membre. Le responsable n'a pas de limite. */
export const MESSAGES_PAR_JOUR_MEMBRE = 20;

/** Messages de la conversation renvoyés au modèle : les messages reçus et les réponses du bot comptent. */
export const HISTORIQUE_MESSAGES = 20;

/** Plafond de coût d'une conversation, pour tous les profils. */
export const PLAFOND_CONVERSATION_DOLLARS = 0.1;

/** Plafond de coût d'une journée pour l'ensemble des conversations des membres. Le responsable n'y entre pas. */
export const PLAFOND_JOUR_DOLLARS = 2;

// --- Page « Coûts » du responsable (SPEC.md, « Sur les pages », décisions du 15 décembre 2026) ---

/**
 * Nombre de jours au plus qu'une demande de la page « Coûts » peut couvrir. La page en demande 7 ; cette limite
 * empêche seulement une demande fabriquée à la main de faire lire au back des années de journal d'un coup.
 */
export const COUTS_PERIODE_MAX_JOURS = 31;

// --- Bouton « Confirmer » (SPEC.md, « Validation humaine ») ---

/** Durée de validité d'une action en attente. Passé ce délai, le clic est refusé avec un message clair. */
export const DUREE_ACTION_EN_ATTENTE_MINUTES = 10;

// --- Serveur d'outils ------------------------------------------------------------

/**
 * Durée de validité du jeton signé joint à chaque appel du serveur d'outils (SPEC.md, « Architecture », point 7).
 * Le serveur d'outils refuse de son côté tout jeton plus vieux que sa propre limite, de même valeur.
 */
export const DUREE_JETON_SECONDES = 60;

/**
 * Attente maximale de la réponse du serveur d'outils à un appel (SPEC.md, « Gestion des erreurs »). Elle couvre
 * le pire cas des e-mails envoyés après une écriture (environ 17 s) ; au-delà, l'appel échoue avec une erreur.
 */
export const DELAI_APPEL_OUTIL_SECONDES = 60;
