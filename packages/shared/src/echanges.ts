/**
 * Formats des échanges entre le front et le back, et du créneau affiché en carte.
 * Le back valide chaque demande avec ces schémas ; le front s'en sert pour typer ses appels.
 * Plus bas, les 11 outils : nom, description lue par le modèle, paramètres et résultat, partagés par le back et
 * le serveur d'outils.
 * Les objets sont stricts : une clé inattendue (par exemple un identifiant de membre) est refusée.
 */
// Import en espace de noms, forme recommandée par Zod 4 : le build du front ne garde
// que ce qui sert. Avec `import { z }`, il embarquait toutes les traductions (656 Ko au lieu de 292 Ko).
import * as z from 'zod';
import {
  critereMeteoSchema,
  espaceSchema,
  niveauSchema,
  origineReservationSchema,
  profilSchema,
  statutCreneauSchema,
  typeCreneauSchema,
  verdictMeteoSchema,
} from './domaine.js';
import { MESSAGE_MAX_CARACTERES } from './settings.js';

/** Date et heure au format ISO 8601, avec le décalage horaire, par exemple 2026-12-12T18:00:00+01:00. */
const dateHeureSchema = z.iso.datetime({ offset: true, error: 'Date et heure invalides.' });

// --- Erreurs ---------------------------------------------------------------------

/**
 * Forme commune de toutes les erreurs du back : un code stable, que le front peut tester,
 * et un message écrit pour la personne, que le front affiche tel quel.
 */
export const erreurReponseSchema = z.strictObject({
  erreur: z.string(),
  message: z.string(),
});
export type ErreurReponse = z.infer<typeof erreurReponseSchema>;

// --- Connexion (SPEC.md, « Comptes et niveaux » et « Garde-fous retenus ») -----

/** Demande de connexion par e-mail et mot de passe. La longueur minimale ne vaut qu'au choix du mot de passe (étape 5, non construite). */
export const connexionDemandeSchema = z.strictObject({
  email: z.email({ error: 'Adresse e-mail invalide.' }),
  motDePasse: z.string().min(1, { error: 'Mot de passe requis.' }),
});
export type ConnexionDemande = z.infer<typeof connexionDemandeSchema>;

/**
 * Ce que le front sait de la personne connectée.
 * Le niveau est vide pour le responsable : il réserve tout créneau, quel que soit le niveau requis.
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

/** Le membre visé, tel que le serveur d'outils l'a trouvé : de quoi le nommer dans la réponse. */
export const membreViseSchema = z.strictObject({
  id: z.int().positive(),
  nom: z.string(),
});
export type MembreVise = z.infer<typeof membreViseSchema>;

/**
 * Une réservation active dont la séance n'est pas terminée, avec sa séance. `annulable` est décidé par le code pour la personne
 * qui demande (le responsable n'est pas tenu par les 24 h) ; `remarque` dit pourquoi elle ne l'est plus.
 */
export const reservationAfficheeSchema = z.strictObject({
  id: z.int().positive(),
  creneauId: z.int().positive(),
  titre: z.string(),
  type: typeCreneauSchema,
  debut: dateHeureSchema,
  fin: dateHeureSchema,
  site: z.string(),
  espace: espaceSchema,
  origine: origineReservationSchema,
  annulable: z.boolean(),
  remarque: z.string().nullable(),
});
export type ReservationAffichee = z.infer<typeof reservationAfficheeSchema>;

/**
 * Réservations montrées en cartes sous la réponse du bot, telles que `mes_reservations` les a rendues
 * (SPEC.md, « Dans le chat » ; décision du 14 décembre 2026) : celles de la personne, ou celles d'un membre
 * pour le responsable (`membreVise`). Comme les créneaux, elles ne viennent jamais du texte du modèle.
 */
export const reservationsAfficheesSchema = z.strictObject({
  membreVise: membreViseSchema.nullable(),
  reservations: z.array(reservationAfficheeSchema),
});
export type ReservationsAffichees = z.infer<typeof reservationsAfficheesSchema>;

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

/**
 * Réponse du back à un message du chat : le texte du bot, les cartes (créneaux, et réservations si
 * `mes_reservations` a été appelé pendant ce message) et l'éventuelle action à confirmer.
 */
export const chatReponseSchema = z.strictObject({
  texte: z.string(),
  creneaux: z.array(creneauAfficheSchema),
  reservations: reservationsAfficheesSchema.nullable(),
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

/**
 * Nom et description de chaque outil, tels que le modèle les lit. Ils vivent ici pour que le serveur d'outils
 * qui les déclare et le back qui les présente au modèle utilisent exactement le même texte.
 */
export const OUTIL_LISTER_CRENEAUX = {
  nom: 'lister_creneaux',
  description:
    'Liste les créneaux à venir du club, avec les places restantes et la météo prévue pour les séances ' +
    'en extérieur. Sans période : les 7 prochains jours. Au plus 31 jours par demande. Les heures sont ' +
    'celles de Bruxelles. Les valeurs (places, météo) sont calculées par le serveur : ne les modifie pas.',
} as const;

export const OUTIL_RESERVER = {
  nom: 'reserver',
  description:
    'Prépare la réservation d’un créneau pour la personne connectée. Rien n’est écrit : le serveur vérifie ' +
    'les règles et rend un résumé, puis la personne confirme elle-même par un bouton. Si la réservation est ' +
    'refusée, explique la raison donnée et propose d’autres créneaux.',
} as const;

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

// --- Réservations de la personne, et leur annulation (étape 2) ------------------------------
// SPEC.md, « Annuler et modifier » et « Outils et périmètre de chaque outil » (décisions du 10 et du 14 décembre 2026).

/*
 * `complementResponsable` : phrase ajoutée à la description pour le responsable seulement. Le modèle d'un membre
 * ne lit donc jamais le nom `membreViseId`, qu'il n'a pas le droit d'utiliser (SPEC.md, « Architecture », point 3).
 */
export const OUTIL_MES_RESERVATIONS = {
  nom: 'mes_reservations',
  description:
    'Liste les réservations de la personne connectée dont la séance n’est pas terminée, dans l’ordre chronologique, et dit pour chacune ' +
    'si elle peut encore être annulée. Les valeurs sont calculées par le serveur : ne les modifie pas.',
  complementResponsable: 'Le responsable peut aussi voir celles d’un membre, en donnant membreViseId.',
} as const;

export const OUTIL_ANNULER_RESERVATION = {
  nom: 'annuler_reservation',
  description:
    'Prépare l’annulation de réservations à venir : une, plusieurs choisies par la personne, ou toutes. ' +
    'Montre d’abord les réservations avec mes_reservations et laisse la personne choisir. Rien n’est écrit : ' +
    'le serveur vérifie les règles et rend un résumé, puis la personne confirme elle-même par un bouton.',
  complementResponsable: 'Le responsable peut aussi annuler celles d’un membre, en donnant membreViseId.',
} as const;

/**
 * Membre visé par le responsable. Ce n'est jamais l'identité de la personne qui agit : elle vient du jeton.
 * Un membre qui envoie ce paramètre est refusé par le serveur d'outils.
 */
const membreViseIdSchema = z
  .int()
  .positive()
  .optional()
  .describe('Réservé au responsable : identifiant du membre concerné. À omettre pour ses propres réservations.');

/** Paramètres de `mes_reservations` : rien pour ses propres réservations ; le membre visé, pour le responsable. */
export const mesReservationsParametresSchema = z.strictObject({
  membreViseId: membreViseIdSchema,
});
export type MesReservationsParametres = z.infer<typeof mesReservationsParametresSchema>;

/**
 * Résultat de `mes_reservations`. `membreVise` est vide quand la personne regarde ses propres réservations.
 * C'est exactement ce que le front affiche en cartes : le même schéma sert aux deux.
 */
export const mesReservationsResultatSchema = reservationsAfficheesSchema;
export type MesReservationsResultat = z.infer<typeof mesReservationsResultatSchema>;

/** Valeur qui demande d'annuler toutes les réservations à venir. */
export const TOUTES_LES_RESERVATIONS = 'toutes';

/** Paramètres de `annuler_reservation` : les réservations choisies, ou « toutes ». */
export const annulerReservationParametresSchema = z.strictObject({
  reservations: z
    .union([z.literal(TOUTES_LES_RESERVATIONS), z.array(z.int().positive()).min(1)])
    .describe(
      'Identifiants des réservations choisies par la personne, tels que mes_reservations les donne, ' +
        'ou "toutes" pour toutes ses réservations à venir.',
    ),
  membreViseId: membreViseIdSchema,
});
export type AnnulerReservationParametres = z.infer<typeof annulerReservationParametresSchema>;

/**
 * Raisons d'un refus d'annulation, décidées par le code :
 * - `reservation_introuvable` : une réservation demandée n'est pas une réservation active de la personne concernée ;
 * - `aucune_reservation` : « toutes », mais il n'y a aucune réservation à venir ;
 * - `plus_annulable` : aucune des réservations demandées ne peut encore être annulée.
 */
export const RAISONS_REFUS_ANNULATION = ['reservation_introuvable', 'aucune_reservation', 'plus_annulable'] as const;
export const raisonRefusAnnulationSchema = z.enum(RAISONS_REFUS_ANNULATION);
export type RaisonRefusAnnulation = z.infer<typeof raisonRefusAnnulationSchema>;

/**
 * Issue de `annuler_reservation` :
 * - `a_confirmer` : vérification à blanc, rien n'est écrit ;
 * - `annulees` : écrites, après le clic et une nouvelle vérification ;
 * - `refusee` : rien n'est écrit.
 */
export const STATUTS_RESULTAT_ANNULER = ['a_confirmer', 'annulees', 'refusee'] as const;

/**
 * Résultat de `annuler_reservation`. `reservationIds` donne les réservations qui seront annulées (à blanc)
 * ou qui l'ont été (après le clic) : jamais celles qui ne peuvent plus l'être, citées dans les avertissements.
 * Le back doit garder cette liste précise comme paramètres de l'action à confirmer : le clic annule alors
 * exactement ce que le résumé montre, même si « toutes » avait été demandé.
 */
export const annulerReservationResultatSchema = z.strictObject({
  statut: z.enum(STATUTS_RESULTAT_ANNULER),
  membreVise: membreViseSchema.nullable(),
  reservationIds: z.array(z.int().positive()),
  resume: z.string(),
  avertissements: z.array(z.string()),
  raisonRefus: raisonRefusAnnulationSchema.nullable(),
});
export type AnnulerReservationResultat = z.infer<typeof annulerReservationResultatSchema>;

// --- Modifier une réservation (étape 2) ------------------------------------------------------
// SPEC.md, « Annuler et modifier » : réserver la nouvelle séance, puis annuler l'ancienne.

export const OUTIL_MODIFIER_RESERVATION = {
  nom: 'modifier_reservation',
  description:
    'Prépare le remplacement d’une réservation à venir de la personne connectée par une autre séance : ' +
    'la nouvelle est réservée et l’ancienne annulée, ensemble. Rien n’est écrit : le serveur vérifie les règles ' +
    'et rend un résumé, puis la personne confirme elle-même par un bouton. Si c’est refusé, explique la raison ' +
    'donnée : l’ancienne réservation est gardée.',
} as const;

/** Paramètres de `modifier_reservation` : la réservation à remplacer et la nouvelle séance. La personne est celle du jeton. */
export const modifierReservationParametresSchema = z.strictObject({
  reservationId: z.int().positive().describe('Identifiant de la réservation à remplacer, tel que mes_reservations le donne.'),
  creneauId: z.int().positive().describe('Identifiant du nouveau créneau, tel que lister_creneaux le donne.'),
});
export type ModifierReservationParametres = z.infer<typeof modifierReservationParametresSchema>;

/**
 * Raisons d'un refus de modification, toutes décidées par le code : celles de la réservation (pour la nouvelle séance),
 * plus trois propres à la modification :
 * - `reservation_introuvable` : la réservation à remplacer n'est pas une réservation active de la personne ;
 * - `plus_modifiable` : elle ne peut plus être annulée (séance commencée, ou moins de 24 h pour un membre) ;
 * - `meme_seance` : la nouvelle séance est celle déjà réservée.
 */
export const RAISONS_REFUS_MODIFICATION = [
  ...RAISONS_REFUS_RESERVATION,
  'reservation_introuvable',
  'plus_modifiable',
  'meme_seance',
] as const;
export const raisonRefusModificationSchema = z.enum(RAISONS_REFUS_MODIFICATION);
export type RaisonRefusModification = z.infer<typeof raisonRefusModificationSchema>;

/**
 * Issue de `modifier_reservation` :
 * - `a_confirmer` : vérification à blanc, rien n'est écrit ;
 * - `modifiee` : la nouvelle réservation et l'annulation de l'ancienne sont écrites ensemble, après le clic ;
 * - `refusee` : rien n'est écrit, l'ancienne réservation reste active.
 */
export const STATUTS_RESULTAT_MODIFIER = ['a_confirmer', 'modifiee', 'refusee'] as const;

/** Résultat de `modifier_reservation`. Le résumé est toujours écrit par le code. */
export const modifierReservationResultatSchema = z.strictObject({
  statut: z.enum(STATUTS_RESULTAT_MODIFIER),
  reservationId: z.int().positive(),
  creneauId: z.int().positive(),
  resume: z.string(),
  avertissements: z.array(z.string()),
  raisonRefus: raisonRefusModificationSchema.nullable(),
  nouvelleReservationId: z.int().positive().nullable(),
});
export type ModifierReservationResultat = z.infer<typeof modifierReservationResultatSchema>;

// --- Outils du responsable : lectures (étape 2) ----------------------------------------------
// SPEC.md, « Le responsable et ses créneaux » (décisions du 14 décembre 2026). Chaque outil refuse un autre profil.
// Le numéro d'un membre sert seulement aux outils (`membreViseId`) : jamais l'e-mail, et le bot n'écrit pas le numéro.

export const OUTIL_LISTER_LIEUX = {
  nom: 'lister_lieux',
  description:
    'Réservé au responsable. Liste les lieux du club, avec leur numéro, leur site, leur espace et s’ils sont en ' +
    'extérieur. Un créneau se place toujours dans un de ces lieux : le responsable n’en ajoute pas.',
} as const;

export const OUTIL_LISTE_MEMBRES = {
  nom: 'liste_membres',
  description:
    'Réservé au responsable. Liste les membres du club, par ordre alphabétique : numéro, nom et niveau. ' +
    'Le numéro sert à désigner un membre dans les autres outils (membreViseId) : ne l’écris pas dans ta réponse.',
} as const;

export const OUTIL_LISTE_INSCRITS = {
  nom: 'liste_inscrits',
  description:
    'Réservé au responsable. Liste les inscrits d’un créneau, par ordre alphabétique : numéro, nom et niveau. ' +
    'Le numéro sert à désigner un membre dans les autres outils (membreViseId) : ne l’écris pas dans ta réponse.',
} as const;

/** Paramètres de `lister_lieux` et de `liste_membres` : aucun. Un paramètre en trop fait refuser l'appel. */
export const sansParametreSchema = z.strictObject({});
export type SansParametre = z.infer<typeof sansParametreSchema>;

/** Un lieu du club (SPEC.md, « Lieux de démonstration »). `exterieur` est déduit de l'espace par le code. */
export const lieuAfficheSchema = z.strictObject({
  id: z.int().positive(),
  site: z.string(),
  espace: espaceSchema,
  exterieur: z.boolean(),
});
export type LieuAffiche = z.infer<typeof lieuAfficheSchema>;

/** Résultat de `lister_lieux` : les lieux, par site puis par espace. */
export const listerLieuxResultatSchema = z.strictObject({
  lieux: z.array(lieuAfficheSchema),
});
export type ListerLieuxResultat = z.infer<typeof listerLieuxResultatSchema>;

/** Un membre tel que le responsable le voit dans une liste : numéro, nom et niveau, jamais l'e-mail. */
export const membreListeSchema = z.strictObject({
  id: z.int().positive(),
  nom: z.string(),
  niveau: niveauSchema,
});
export type MembreListe = z.infer<typeof membreListeSchema>;

/** Résultat de `liste_membres` : les comptes de profil membre, figurants compris, par ordre alphabétique. */
export const listeMembresResultatSchema = z.strictObject({
  membres: z.array(membreListeSchema),
});
export type ListeMembresResultat = z.infer<typeof listeMembresResultatSchema>;

/** Paramètres de `liste_inscrits` : le créneau. */
export const listeInscritsParametresSchema = z.strictObject({
  creneauId: z.int().positive().describe('Identifiant du créneau, tel que lister_creneaux le donne.'),
});
export type ListeInscritsParametres = z.infer<typeof listeInscritsParametresSchema>;

/**
 * Un inscrit : la personne d'une réservation active. Niveau vide pour le responsable inscrit à sa propre séance :
 * il n'a pas de niveau.
 */
export const inscritSchema = z.strictObject({
  id: z.int().positive(),
  nom: z.string(),
  niveau: niveauSchema.nullable(),
});
export type Inscrit = z.infer<typeof inscritSchema>;

/** Résultat de `liste_inscrits` : le créneau, pour le nommer dans la réponse, et ses inscrits par ordre alphabétique. */
export const listeInscritsResultatSchema = z.strictObject({
  creneau: z.strictObject({
    id: z.int().positive(),
    titre: z.string(),
    debut: dateHeureSchema,
    fin: dateHeureSchema,
    statut: statutCreneauSchema,
  }),
  inscrits: z.array(inscritSchema),
});
export type ListeInscritsResultat = z.infer<typeof listeInscritsResultatSchema>;

// --- Outils du responsable : créneaux (étape 2) ----------------------------------------------
// SPEC.md, « Le responsable et ses créneaux » et « Outils » (décisions du 14 décembre 2026).
// Le jour et les heures sont donnés séparément, heure de Bruxelles : le code calcule le décalage horaire, jamais le modèle.

export const OUTIL_AJOUTER_CRENEAU = {
  nom: 'ajouter_creneau',
  description:
    'Réservé au responsable. Prépare l’ajout d’un créneau. Rien n’est écrit : le serveur vérifie les règles et rend ' +
    'un résumé, puis le responsable confirme lui-même par un bouton. Le lieu vient de lister_lieux. ' +
    'Le jour au format AAAA-MM-JJ, les heures au format HH:MM, heure de Bruxelles ; la séance tient sur un seul jour.',
} as const;

export const OUTIL_MODIFIER_CRENEAU = {
  nom: 'modifier_creneau',
  description:
    'Réservé au responsable. Prépare la modification d’un créneau : ne donne que ce qui change. Les réservations ' +
    'sont gardées et les inscrits prévenus par e-mail. Rien n’est écrit : le serveur vérifie les règles et rend ' +
    'un résumé, puis le responsable confirme lui-même par un bouton.',
} as const;

export const OUTIL_ANNULER_CRENEAU = {
  nom: 'annuler_creneau',
  description:
    'Réservé au responsable. Prépare l’annulation d’un créneau : ses réservations seront annulées et les inscrits ' +
    'prévenus par e-mail. Rien n’est écrit : le serveur vérifie les règles et rend un résumé, puis le responsable ' +
    'confirme lui-même par un bouton.',
} as const;

/** Heure de Bruxelles sur 24 heures, au format HH:MM. */
const heureSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** Les champs d'un créneau, tels que le responsable les donne. */
const champsCreneau = {
  titre: z.string().trim().min(1).describe('Titre de la séance, par exemple « Cours débutant ».'),
  type: typeCreneauSchema.describe('cours, libre ou sortie. Une sortie a lieu seulement en falaise.'),
  lieuId: z.int().positive().describe('Numéro du lieu, tel que lister_lieux le donne.'),
  jour: z.iso.date().describe('Jour de la séance, au format AAAA-MM-JJ.'),
  heureDebut: heureSchema.describe('Heure de début, au format HH:MM, heure de Bruxelles.'),
  heureFin: heureSchema.describe('Heure de fin, au format HH:MM, le même jour.'),
  niveauRequis: niveauSchema.describe('Niveau minimum : debutant, intermediaire ou professionnel.'),
  nombrePlaces: z.int().positive().describe('Nombre de places, au moins 1.'),
};

/** Paramètres de `ajouter_creneau` : tous les champs du créneau. */
export const ajouterCreneauParametresSchema = z.strictObject(champsCreneau);
export type AjouterCreneauParametres = z.infer<typeof ajouterCreneauParametresSchema>;

/** Paramètres de `modifier_creneau` : le créneau, puis seulement les champs qui changent. */
export const modifierCreneauParametresSchema = z.strictObject({
  creneauId: z.int().positive().describe('Identifiant du créneau, tel que lister_creneaux le donne.'),
  titre: champsCreneau.titre.optional(),
  type: champsCreneau.type.optional(),
  lieuId: champsCreneau.lieuId.optional(),
  jour: champsCreneau.jour.optional(),
  heureDebut: champsCreneau.heureDebut.optional(),
  heureFin: champsCreneau.heureFin.optional(),
  niveauRequis: champsCreneau.niveauRequis.optional(),
  nombrePlaces: champsCreneau.nombrePlaces.optional(),
});
export type ModifierCreneauParametres = z.infer<typeof modifierCreneauParametresSchema>;

/** Paramètres de `annuler_creneau` : le créneau. */
export const annulerCreneauParametresSchema = z.strictObject({
  creneauId: z.int().positive().describe('Identifiant du créneau, tel que lister_creneaux le donne.'),
});
export type AnnulerCreneauParametres = z.infer<typeof annulerCreneauParametresSchema>;

/**
 * Raisons d'un refus sur un créneau, toutes décidées par le code :
 * - `creneau_introuvable`, `creneau_annule`, `seance_commencee` : le créneau à modifier ou à annuler ;
 * - `lieu_introuvable`, `sortie_hors_falaise`, `horaires_invalides` (fin avant le début), `debut_passe`,
 *   `places_insuffisantes` (moins de places que de réservations actives) : le créneau tel qu'il serait ;
 * - `aucun_changement` : une modification qui ne change rien.
 */
export const RAISONS_REFUS_CRENEAU = [
  'creneau_introuvable',
  'creneau_annule',
  'seance_commencee',
  'lieu_introuvable',
  'sortie_hors_falaise',
  'horaires_invalides',
  'debut_passe',
  'places_insuffisantes',
  'aucun_changement',
] as const;
export const raisonRefusCreneauSchema = z.enum(RAISONS_REFUS_CRENEAU);
export type RaisonRefusCreneau = z.infer<typeof raisonRefusCreneauSchema>;

/**
 * Résultat commun aux trois écritures d'un créneau. `a_confirmer` : vérifié à blanc, rien n'est écrit ;
 * `refuse` : rien n'est écrit. Le résumé est toujours écrit par le code.
 */
function resultatCreneauSchema<S extends string>(statutEcrit: S) {
  return z.strictObject({
    statut: z.enum(['a_confirmer', statutEcrit, 'refuse']),
    /** Le créneau concerné ; pour un ajout, vide tant qu'il n'est pas écrit. */
    creneauId: z.int().positive().nullable(),
    resume: z.string(),
    avertissements: z.array(z.string()),
    raisonRefus: raisonRefusCreneauSchema.nullable(),
  });
}

/** Résultat de `ajouter_creneau` : `ajoute` après le clic. */
export const ajouterCreneauResultatSchema = resultatCreneauSchema('ajoute');
export type AjouterCreneauResultat = z.infer<typeof ajouterCreneauResultatSchema>;

/** Résultat de `modifier_creneau` : `modifie` après le clic. */
export const modifierCreneauResultatSchema = resultatCreneauSchema('modifie');
export type ModifierCreneauResultat = z.infer<typeof modifierCreneauResultatSchema>;

/** Résultat de `annuler_creneau` : `annule` après le clic. */
export const annulerCreneauResultatSchema = resultatCreneauSchema('annule');
export type AnnulerCreneauResultat = z.infer<typeof annulerCreneauResultatSchema>;

// --- Page « Mes réservations » (étape 2) -----------------------------------------------------
// SPEC.md, « Sur les pages » (décisions du 14 décembre 2026).

/**
 * Réponse de `GET /api/mon-espace` : les réservations de la personne connectée dont la séance n'est pas terminée,
 * telles que `mes_reservations` les rend. Le niveau n'y est pas : le front le connaît déjà par la session.
 */
export const monEspaceReponseSchema = z.strictObject({
  reservations: z.array(reservationAfficheeSchema),
});
export type MonEspaceReponse = z.infer<typeof monEspaceReponseSchema>;

// --- Page « Coûts » du responsable (sous-étape 2.8) ------------------------------------------
// SPEC.md, « Sur les pages » (décisions du 15 décembre 2026). Les chiffres viennent du journal.

/** Paramètres de `GET /api/administration/couts` : premier et dernier jour, compris, au format AAAA-MM-JJ (Bruxelles). */
export const coutsParametresSchema = z.strictObject({
  du: z.iso.date(),
  au: z.iso.date(),
});
export type CoutsParametres = z.infer<typeof coutsParametresSchema>;

/** Ce que les appels au modèle ont consommé : nombre d'appels, tokens en entrée et en sortie, coût en dollars. */
export const consommationSchema = z.strictObject({
  appels: z.int().nonnegative(),
  tokensEntree: z.int().nonnegative(),
  tokensSortie: z.int().nonnegative(),
  coutDollars: z.number().nonnegative(),
});
export type Consommation = z.infer<typeof consommationSchema>;

/** La consommation d'un jour de Bruxelles : une ligne du tableau de la page « Coûts ». */
export const consommationDuJourSchema = z.strictObject({
  jour: z.iso.date(),
  ...consommationSchema.shape,
});
export type ConsommationDuJour = z.infer<typeof consommationDuJourSchema>;

/**
 * Réponse de `GET /api/administration/couts`.
 *
 * - `jours` : un élément par jour de la période, dans l'ordre, jours sans appel compris (à zéro) ;
 * - `total` : la somme de ces jours ;
 * - `aujourdhui` : le coût du jour face au plafond journalier. Comme le plafond, ce coût ne compte que les
 *   conversations des membres ; `jours` et `total` comptent aussi celles du responsable.
 */
export const coutsReponseSchema = z.strictObject({
  jours: z.array(consommationDuJourSchema),
  total: consommationSchema,
  aujourdhui: z.strictObject({
    coutMembresDollars: z.number().nonnegative(),
    plafondDollars: z.number().positive(),
  }),
});
export type CoutsReponse = z.infer<typeof coutsReponseSchema>;
