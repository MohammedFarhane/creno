/**
 * Réglages métier du serveur d'outils : seuils météo, délais, limites.
 * Aucune de ces valeurs n'est écrite ailleurs dans le code (CLAUDE.md, règle n° 9).
 * Les seuils météo doivent rester identiques aux consignes CS-5 du club : un test le vérifie.
 */

/** Seuils d'une météo adéquate pour une séance en extérieur. */
export interface SeuilsMeteo {
  /** Pluie par heure pendant la séance : il faut rester strictement en dessous (mm). */
  readonly pluieSeanceMaxMmParHeure: number;
  /** Pluie cumulée sur les 24 h avant la séance : il faut rester strictement en dessous (mm). */
  readonly pluie24hMaxMm: number;
  /** Température minimale permise, comprise (°C). */
  readonly temperatureMinC: number;
  /** Température maximale permise, comprise (°C). */
  readonly temperatureMaxC: number;
  /** Humidité maximale permise, comprise (%). */
  readonly humiditeMaxPourcent: number;
  /** Vent maximal permis, compris (km/h). */
  readonly ventMaxKmh: number;
}

/**
 * Seuils météo. SPEC.md, « Météo dans le chat », et consignes CS-5 du club.
 * Ce sont des valeurs de départ pour la démonstration, pas des normes de sécurité.
 */
export const SEUILS_METEO: SeuilsMeteo = {
  pluieSeanceMaxMmParHeure: 0.1,
  pluie24hMaxMm: 1,
  temperatureMinC: 5,
  temperatureMaxC: 28,
  humiditeMaxPourcent: 80,
  ventMaxKmh: 30,
};

/** Au-delà de ce nombre de jours avant le début de la séance, la prévision est jugée trop lointaine. */
export const HORIZON_PREVISION_JOURS = 7;

/**
 * Jours de prévision demandés à Open-Meteo, à partir d'aujourd'hui 0 h (temps universel) : l'horizon,
 * plus le jour en cours, plus un jour pour une séance qui finirait le lendemain de son début.
 */
export const JOURS_DE_PREVISION = HORIZON_PREVISION_JOURS + 2;

/** Durée pendant laquelle une prévision est gardée en mémoire, par coordonnées (SPEC.md, « Gestion des erreurs »). */
export const MEMOIRE_METEO_MINUTES = 30;

/** Appels à Open-Meteo (SPEC.md, « Garde-fous retenus », Robustesse). Valeurs choisies le 9 décembre 2026. */
export const OPEN_METEO = {
  /** Délai maximal d'un appel, en millisecondes. */
  delaiMaxMs: 5_000,
  /** Nombre d'appels au total, premier essai compris. Au pire : 3 × 5 s avant le verdict « météo inconnue ». */
  appelsMax: 3,
} as const;

/** Délai de 24 h : annulation possible au plus tard 24 h avant ; réservation prise à moins de 24 h non annulable. */
export const DELAI_ANNULATION_HEURES = 24;

/** Période de recherche de `lister_creneaux` (décision du 9 décembre 2026). */
export const PERIODE_LISTER_CRENEAUX = {
  /** Sans période donnée : les jours qui suivent l'instant présent. */
  parDefautJours: 7,
  /** Période maximale par demande, pour garder une réponse courte. */
  maxJours: 31,
} as const;

/** Durée de validité du jeton signé que le back joint à chaque appel (SPEC.md, « Architecture », point 7). */
export const DUREE_JETON_SECONDES = 60;

/** Créneaux de démonstration : nombre de semaines préparées à partir du jour du lancement (SPEC.md, « Créneaux de démonstration »). */
export const SEMAINES_DE_DEMONSTRATION = 4;

/**
 * Envoi des e-mails (SPEC.md, « Par e-mail » et « Gestion des erreurs » ; décision du 14 décembre 2026).
 * Au pire : 3 essais de 5 s et 2 pauses de 1 s, soit environ 17 s, bien sous les 60 s que le back accorde
 * à un appel au serveur d'outils.
 */
export const EMAIL = {
  /** Expéditeur affiché. Le domaine « .example » est réservé aux exemples : il n'appartient à personne. */
  expediteur: 'VerticalSquad Club <ne-pas-repondre@verticalsquad.example>',
  /** Délai maximal d'un essai, en millisecondes. */
  delaiMaxMs: 5_000,
  /** Nombre d'essais au total, premier compris. Ensuite : ligne au journal et message à la personne. */
  essaisMax: 3,
  /** Pause entre deux essais, en millisecondes. */
  pauseMs: 1_000,
} as const;
