/**
 * Réglages que le navigateur doit connaître.
 * Seuls ceux dont le front a besoin vivent ici ; tous les autres restent dans
 * apps/back/src/config/settings.ts et apps/tools-server/src/config/settings.ts.
 */

/**
 * Longueur maximale d'un message envoyé au chat, en caractères.
 *
 * Le front s'en sert pour limiter la saisie, et le back pour refuser un message
 * trop long avant tout appel au modèle : un seul endroit pour les deux.
 * SPEC.md, « Entrées » et « Gestion des erreurs et limites d'exécution ».
 */
export const MESSAGE_MAX_CARACTERES = 1000;
