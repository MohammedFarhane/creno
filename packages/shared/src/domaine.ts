/**
 * Valeurs fermées du domaine de Créno : niveaux, profils, espaces, types, statuts, météo.
 * Chaque liste donne les valeurs stockées en base (sans accent) et leur libellé affiché.
 * Aucune règle métier ici : comparer des niveaux ou juger la météo se fait dans tools-server/src/rules.
 */
// Import en espace de noms, forme recommandée par Zod 4 : le build du front ne garde
// que ce qui sert. Avec `import { z }`, il embarquait toutes les traductions (656 Ko au lieu de 292 Ko).
import * as z from 'zod';

// --- Niveaux (SPEC.md, « Entrées » et « Comptes et niveaux ») -----------------

/**
 * Les trois niveaux de pratique.
 * L'ordre du tableau suit la SPEC, mais il ne sert pas à comparer deux niveaux :
 * cette comparaison est une règle métier, écrite dans tools-server/src/rules.
 */
export const NIVEAUX = ['debutant', 'intermediaire', 'professionnel'] as const;
export const niveauSchema = z.enum(NIVEAUX);
export type Niveau = z.infer<typeof niveauSchema>;
export const LIBELLES_NIVEAU: Record<Niveau, string> = {
  debutant: 'Débutant',
  intermediaire: 'Intermédiaire',
  professionnel: 'Professionnel',
};

// --- Profils (SPEC.md, « Objectif et vue d'ensemble ») ------------------------

/** Profil d'une personne connectée : il décide des outils et des pages permis. */
export const PROFILS = ['membre', 'responsable'] as const;
export const profilSchema = z.enum(PROFILS);
export type Profil = z.infer<typeof profilSchema>;
export const LIBELLES_PROFIL: Record<Profil, string> = {
  membre: 'Membre',
  responsable: 'Responsable',
};

// --- Espaces (SPEC.md, « Entrées » et « Types et espaces ») -------------------

/** Les trois sortes d'espaces. Intérieur ou extérieur se déduit de l'espace, dans les règles. */
export const ESPACES = ['salle', 'mur_exterieur', 'falaise'] as const;
export const espaceSchema = z.enum(ESPACES);
export type Espace = z.infer<typeof espaceSchema>;
export const LIBELLES_ESPACE: Record<Espace, string> = {
  salle: 'Salle',
  mur_exterieur: 'Mur extérieur',
  falaise: 'Falaise',
};

// --- Types de créneau (SPEC.md, « Entrées ») ----------------------------------

export const TYPES_CRENEAU = ['cours', 'libre', 'sortie'] as const;
export const typeCreneauSchema = z.enum(TYPES_CRENEAU);
export type TypeCreneau = z.infer<typeof typeCreneauSchema>;
export const LIBELLES_TYPE_CRENEAU: Record<TypeCreneau, string> = {
  cours: 'Cours',
  libre: 'Séance libre',
  sortie: 'Sortie',
};

// --- Statuts (SPEC.md, « Entrées ») : rien n'est supprimé, tout passe par eux ---

export const STATUTS_CRENEAU = ['ouvert', 'annule', 'annule_meteo'] as const;
export const statutCreneauSchema = z.enum(STATUTS_CRENEAU);
export type StatutCreneau = z.infer<typeof statutCreneauSchema>;
export const LIBELLES_STATUT_CRENEAU: Record<StatutCreneau, string> = {
  ouvert: 'Ouvert',
  annule: 'Annulé',
  annule_meteo: 'Annulé pour météo',
};

/**
 * Statuts d'une réservation, miroir de la base (`001_tables.sql` renvoie ici). Aucun code ne les importe : le
 * serveur d'outils les écrit en SQL. « annulee_meteo » était prévu pour l'étape 6, non construite.
 */
export const STATUTS_RESERVATION = ['active', 'annulee', 'annulee_meteo'] as const;
export const statutReservationSchema = z.enum(STATUTS_RESERVATION);
export type StatutReservation = z.infer<typeof statutReservationSchema>;
export const LIBELLES_STATUT_RESERVATION: Record<StatutReservation, string> = {
  active: 'Active',
  annulee: 'Annulée',
  annulee_meteo: 'Annulée pour météo',
};

/** Origine d'une réservation : l'inscription d'office reste annulable jusqu'au début (SPEC.md, « Annuler et modifier »). */
export const ORIGINES_RESERVATION = ['membre', 'office'] as const;
export const origineReservationSchema = z.enum(ORIGINES_RESERVATION);
export type OrigineReservation = z.infer<typeof origineReservationSchema>;
export const LIBELLES_ORIGINE_RESERVATION: Record<OrigineReservation, string> = {
  membre: 'Réservée par le membre',
  office: "Inscription d'office",
};

// --- Météo (SPEC.md, « Météo dans le chat ») ----------------------------------

/**
 * Verdict météo d'une séance en extérieur, rendu par le code.
 * - bonne / mauvaise : tous les critères respectés, ou au moins un non respecté ;
 * - inconnue : Open-Meteo indisponible, le bot ne doit rien inventer ;
 * - trop_lointaine : la séance est au-delà de l'horizon de prévision.
 */
export const VERDICTS_METEO = ['bonne', 'mauvaise', 'inconnue', 'trop_lointaine'] as const;
export const verdictMeteoSchema = z.enum(VERDICTS_METEO);
export type VerdictMeteo = z.infer<typeof verdictMeteoSchema>;
export const LIBELLES_VERDICT_METEO: Record<VerdictMeteo, string> = {
  bonne: 'Météo favorable',
  mauvaise: 'Météo à risque',
  inconnue: 'Météo inconnue',
  trop_lointaine: 'Trop tôt pour une prévision',
};

/** Le critère qui rend la météo mauvaise : le code le désigne, le modèle l'explique. */
export const CRITERES_METEO = ['pluie_seance', 'pluie_24h', 'temperature', 'humidite', 'vent'] as const;
export const critereMeteoSchema = z.enum(CRITERES_METEO);
export type CritereMeteo = z.infer<typeof critereMeteoSchema>;
export const LIBELLES_CRITERE_METEO: Record<CritereMeteo, string> = {
  pluie_seance: 'Pluie pendant la séance',
  pluie_24h: 'Pluie sur les 24 h précédentes',
  temperature: 'Température',
  humidite: 'Humidité',
  vent: 'Vent',
};
