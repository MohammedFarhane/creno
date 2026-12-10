/**
 * Formats des échanges entre le front et le back, et du créneau affiché en carte.
 * Le back valide chaque demande avec ces schémas ; le front s'en sert pour typer ses appels.
 * Les objets sont stricts : une clé inattendue (par exemple un identifiant de membre) est refusée.
 */
// Import en espace de noms, forme recommandée par Zod 4 : le build du front ne garde
// que ce qui sert. Avec `import { z }`, il embarquait toutes les traductions (656 Ko au lieu de 292 Ko).
import * as z from 'zod';
import {
  critereMeteoSchema,
  espaceSchema,
  niveauSchema,
  profilSchema,
  statutCreneauSchema,
  typeCreneauSchema,
  verdictMeteoSchema,
} from './domaine.js';
import { MESSAGE_MAX_CARACTERES } from './settings.js';

/** Date et heure au format ISO 8601, avec le décalage horaire, par exemple 2026-12-12T18:00:00+01:00. */
const dateHeureSchema = z.iso.datetime({ offset: true, error: 'Date et heure invalides.' });

// --- Connexion (SPEC.md, « Comptes et niveaux » et « Garde-fous retenus ») -----

/** Demande de connexion par e-mail et mot de passe. La longueur minimale ne vaut qu'au choix du mot de passe (étape 5). */
export const connexionDemandeSchema = z.strictObject({
  email: z.email({ error: 'Adresse e-mail invalide.' }),
  motDePasse: z.string().min(1, { error: 'Mot de passe requis.' }),
});
export type ConnexionDemande = z.infer<typeof connexionDemandeSchema>;

/**
 * Ce que le front sait de la personne connectée.
 * Le niveau est vide pour le responsable, qui ne réserve pas.
 */
export const sessionInfoSchema = z.strictObject({
  nom: z.string(),
  profil: profilSchema,
  niveau: niveauSchema.nullable(),
});
export type SessionInfo = z.infer<typeof sessionInfoSchema>;

// --- Chat (SPEC.md, « Entrées » et « Sorties ») -------------------------------

/**
 * Message envoyé au chat.
 * Il ne porte ni identité ni numéro de conversation : le back les lit dans la session,
 * pour qu'aucun des deux ne puisse être choisi par le navigateur.
 */
export const chatDemandeSchema = z.strictObject({
  message: z
    .string()
    .trim()
    .min(1, { error: 'Le message est vide.' })
    .max(MESSAGE_MAX_CARACTERES, {
      error: `Le message dépasse ${MESSAGE_MAX_CARACTERES} caractères.`,
    }),
});
export type ChatDemande = z.infer<typeof chatDemandeSchema>;

/**
 * Prévision résumée pour l'affichage d'une séance en extérieur.
 * Valeurs extrêmes sur les heures de la séance ; la pluie des 24 h précédentes est à part.
 */
export const previsionsSchema = z.strictObject({
  temperatureMinC: z.number(),
  temperatureMaxC: z.number(),
  pluieSeanceMm: z.number().nonnegative(),
  pluie24hAvantMm: z.number().nonnegative(),
  humiditeMaxPourcent: z.number().min(0).max(100),
  ventMaxKmh: z.number().nonnegative(),
});
export type Previsions = z.infer<typeof previsionsSchema>;

/**
 * Météo d'une séance en extérieur, telle que le code l'a jugée (SPEC.md, « Météo dans le chat »).
 * Le critère en cause n'existe que si la météo est mauvaise ; les prévisions, seulement si elles sont connues.
 */
export const meteoAfficheeSchema = z.strictObject({
  verdict: verdictMeteoSchema,
  critereEnCause: critereMeteoSchema.nullable(),
  previsions: previsionsSchema.nullable(),
});
export type MeteoAffichee = z.infer<typeof meteoAfficheeSchema>;

/**
 * Un créneau tel que la carte du front l'affiche (SPEC.md, « Sorties », « Dans le chat »).
 * Toutes les valeurs viennent du serveur d'outils, jamais du texte du modèle :
 * les places restantes et la météo affichées sont donc celles calculées par le code.
 * Météo vide pour une séance en salle. Le statut permet au responsable de distinguer un créneau annulé.
 */
export const creneauAfficheSchema = z.strictObject({
  id: z.int().positive(),
  titre: z.string(),
  type: typeCreneauSchema,
  debut: dateHeureSchema,
  fin: dateHeureSchema,
  site: z.string(),
  espace: espaceSchema,
  exterieur: z.boolean(),
  niveauRequis: niveauSchema,
  placesRestantes: z.int().nonnegative(),
  statut: statutCreneauSchema,
  meteo: meteoAfficheeSchema.nullable(),
});
export type CreneauAffiche = z.infer<typeof creneauAfficheSchema>;

/**
 * Action d'écriture proposée, en attente du clic (SPEC.md, « Validation humaine »).
 * Le résumé et les avertissements sont écrits par le code à partir des paramètres exacts,
 * pour que la personne confirme ce qui sera réellement écrit, et non la version du modèle.
 */
export const actionEnAttenteSchema = z.strictObject({
  id: z.uuid(),
  resume: z.string(),
  avertissements: z.array(z.string()),
  expireA: dateHeureSchema,
});
export type ActionEnAttente = z.infer<typeof actionEnAttenteSchema>;

/** Réponse du back à un message du chat : le texte du bot, les cartes et l'éventuelle action à confirmer. */
export const chatReponseSchema = z.strictObject({
  texte: z.string(),
  creneaux: z.array(creneauAfficheSchema),
  actionEnAttente: actionEnAttenteSchema.nullable(),
});
export type ChatReponse = z.infer<typeof chatReponseSchema>;

// --- Bouton « Confirmer » ou « Annuler » (SPEC.md, « Validation humaine ») -----

export const DECISIONS = ['confirmer', 'annuler'] as const;

/** Clic sur un des deux boutons. Seul ce clic peut déclencher une écriture : un « oui » tapé dans le chat ne passe pas par ici. */
export const confirmationDemandeSchema = z.strictObject({
  actionId: z.uuid({ error: 'Action inconnue.' }),
  decision: z.enum(DECISIONS),
});
export type ConfirmationDemande = z.infer<typeof confirmationDemandeSchema>;

/**
 * Résultat du clic, avec un texte écrit par le code, sans nouvel appel au modèle.
 * - effectue : l'écriture a eu lieu ;
 * - abandonne : la personne a cliqué sur « Annuler » ;
 * - refuse : action expirée, déjà traitée, modifiée, ou une règle n'est plus respectée.
 */
export const RESULTATS_CONFIRMATION = ['effectue', 'abandonne', 'refuse'] as const;
export const confirmationReponseSchema = z.strictObject({
  resultat: z.enum(RESULTATS_CONFIRMATION),
  texte: z.string(),
});
export type ConfirmationReponse = z.infer<typeof confirmationReponseSchema>;

// --- Outils du serveur d'outils (SPEC.md, « Outils et périmètre de chaque outil ») ---
// Le modèle n'envoie que ces paramètres : jamais d'identité, qui vient du jeton signé.
// Objets stricts : un paramètre en trop (par exemple un identifiant de membre) fait refuser l'appel.

/** Paramètres de `lister_creneaux`. Les dates sont des jours de Bruxelles, au format AAAA-MM-JJ. */
export const listerCreneauxParametresSchema = z.strictObject({
  du: z.iso
    .date()
    .optional()
    .describe('Premier jour cherché, au format AAAA-MM-JJ (heure de Bruxelles). Par défaut : maintenant.'),
  au: z.iso
    .date()
    .optional()
    .describe('Dernier jour cherché, compris, au format AAAA-MM-JJ. Par défaut : 7 jours après le début.'),
});
export type ListerCreneauxParametres = z.infer<typeof listerCreneauxParametresSchema>;

/** Résultat de `lister_creneaux` : la période réellement cherchée et les créneaux, calculés par le code. */
export const listerCreneauxResultatSchema = z.strictObject({
  debut: dateHeureSchema,
  fin: dateHeureSchema,
  creneaux: z.array(creneauAfficheSchema),
});
export type ListerCreneauxResultat = z.infer<typeof listerCreneauxResultatSchema>;

/** Paramètres de `reserver` : le créneau seulement. Le membre est celui du jeton. */
export const reserverParametresSchema = z.strictObject({
  creneauId: z.int().positive().describe('Identifiant du créneau, tel que lister_creneaux le donne.'),
});
export type ReserverParametres = z.infer<typeof reserverParametresSchema>;

/** Raisons d'un refus de réservation, toutes décidées par le code (SPEC.md, « Règles métier », Réserver). */
export const RAISONS_REFUS_RESERVATION = [
  'creneau_introuvable',
  'creneau_annule',
  'seance_commencee',
  'niveau_insuffisant',
  'deja_reserve',
  'complet',
  'chevauchement',
] as const;
export const raisonRefusReservationSchema = z.enum(RAISONS_REFUS_RESERVATION);
export type RaisonRefusReservation = z.infer<typeof raisonRefusReservationSchema>;

/**
 * Issue de `reserver` :
 * - `a_confirmer` : vérification à blanc, rien n'est écrit (toute origine sauf le bouton « Confirmer ») ;
 * - `reservee` : écrite, après le clic et une nouvelle vérification ;
 * - `refusee` : une règle n'est pas respectée, rien n'est écrit.
 */
export const STATUTS_RESULTAT_RESERVER = ['a_confirmer', 'reservee', 'refusee'] as const;

/**
 * Résultat de `reserver`. Le résumé est toujours écrit par le code : ce qui sera réservé, ce qui l'a été,
 * ou pourquoi c'est refusé. La personne confirme ce texte-là, jamais une reformulation du modèle.
 */
export const reserverResultatSchema = z.strictObject({
  statut: z.enum(STATUTS_RESULTAT_RESERVER),
  creneauId: z.int().positive(),
  resume: z.string(),
  avertissements: z.array(z.string()),
  raisonRefus: raisonRefusReservationSchema.nullable(),
  reservationId: z.int().positive().nullable(),
});
export type ReserverResultat = z.infer<typeof reserverResultatSchema>;
