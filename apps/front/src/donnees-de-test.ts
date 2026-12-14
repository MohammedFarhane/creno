/**
 * Données partagées par les tests du front : des créneaux, des réservations et une proposition tels que le back les rend.
 * Ce fichier n'entre pas dans l'application compilée.
 */
import type { ActionEnAttente, CreneauAffiche, ReservationAffichee, SessionInfo } from '@creno/shared';

export const LEA: SessionInfo = { nom: 'Léa Martin', profil: 'membre', niveau: 'intermediaire' };
export const CLAIRE: SessionInfo = { nom: 'Claire Dumont', profil: 'responsable', niveau: null };

/** Une sortie en falaise, telle que le serveur d'outils la rend. */
export const SORTIE_BEEZ: CreneauAffiche = {
  id: 7,
  titre: 'Sortie aux Rochers de Beez',
  type: 'sortie',
  debut: '2026-12-12T10:00:00+01:00',
  fin: '2026-12-12T16:00:00+01:00',
  site: 'Rochers de Beez',
  espace: 'falaise',
  exterieur: true,
  niveauRequis: 'intermediaire',
  placesRestantes: 8,
  statut: 'ouvert',
  meteo: {
    verdict: 'mauvaise',
    critereEnCause: 'pluie_24h',
    previsions: {
      temperatureMinC: 5,
      temperatureMaxC: 8.4,
      pluieSeanceMm: 0,
      pluie24hAvantMm: 3.2,
      humiditeMaxPourcent: 85,
      ventMaxKmh: 20,
    },
  },
};

/** Une séance en salle : pas de météo. */
export const SALLE_NAMUR: CreneauAffiche = {
  id: 3,
  titre: 'Grimpe libre du jeudi',
  type: 'libre',
  debut: '2026-12-10T18:30:00+01:00',
  fin: '2026-12-10T21:00:00+01:00',
  site: 'Namur',
  espace: 'salle',
  exterieur: false,
  niveauRequis: 'debutant',
  placesRestantes: 0,
  statut: 'annule',
  meteo: null,
};

/** Une proposition de réservation, en attente du clic. */
export const PROPOSITION: ActionEnAttente = {
  id: '0b6e4f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b',
  resume: 'Réserver « Sortie aux Rochers de Beez » (sortie), samedi 12 décembre 2026, de 10:00 à 16:00, Rochers de Beez, falaise.',
  avertissements: ['La météo prévue est mauvaise : la séance risque d’être remplacée par une séance en salle.'],
  expireA: '2026-12-10T14:32:00+01:00',
};

/** Une réservation encore annulable, telle que `mes_reservations` la rend. */
export const RESERVATION_SALLE: ReservationAffichee = {
  id: 41,
  creneauId: 12,
  titre: 'Grimpe libre du samedi',
  type: 'libre',
  debut: '2026-12-19T10:00:00+01:00',
  fin: '2026-12-19T12:00:00+01:00',
  site: 'Liège',
  espace: 'salle',
  origine: 'membre',
  annulable: true,
  remarque: null,
};

/** Une inscription d'office qui ne peut plus être annulée : la remarque est écrite par le serveur d'outils. */
export const RESERVATION_BLOQUEE: ReservationAffichee = {
  id: 42,
  creneauId: 13,
  titre: 'Cours technique',
  type: 'cours',
  debut: '2026-12-10T18:00:00+01:00',
  fin: '2026-12-10T20:00:00+01:00',
  site: 'Namur',
  espace: 'salle',
  origine: 'office',
  annulable: false,
  remarque: 'Attention : la séance a déjà commencé, elle ne peut plus être annulée.',
};
