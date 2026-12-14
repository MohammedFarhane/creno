/**
 * Règles de réservation d'un créneau, dans l'ordre de la SPEC (« Règles métier », Réserver).
 * Partagées par `reserver` et `modifier_reservation` : une nouvelle séance suit les mêmes règles,
 * qu'elle soit réservée seule ou à la place d'une autre. Fonction pure : elle ne lit rien elle-même.
 */
import { decrireHoraire } from '@creno/server-kit';
import { LIBELLES_NIVEAU, type RaisonRefusReservation } from '@creno/shared';
import type { CreneauLu, MembreLu, SeanceReservee } from '../db/requetes.js';
import { premierChevauchement } from './chevauchement.js';
import { estCommencee } from './delais.js';
import { niveauPermis } from './niveau.js';
import { placesRestantes } from './places.js';

/** Refus d'une règle métier : la raison et son explication, écrites par le code. */
export interface RefusReservation {
  readonly raison: RaisonRefusReservation;
  readonly explication: string;
}

/** Refus quand le créneau demandé n'existe pas. */
export const CRENEAU_INTROUVABLE: RefusReservation = { raison: 'creneau_introuvable', explication: 'Ce créneau n’existe pas.' };

/**
 * Applique les règles de réservation, dans l'ordre : créneau ouvert, séance pas commencée, niveau suffisant
 * (le responsable n'a pas de niveau et réserve tout), pas déjà réservée, place libre, pas de chevauchement.
 *
 * @param reservees les séances que la personne a déjà réservées. Pour une modification, l'appelant
 *   retire la séance remplacée : elle va être annulée, elle ne peut donc pas chevaucher la nouvelle.
 * @returns le premier refus, ou null si la réservation est permise.
 */
export function deciderReservation(
  creneau: CreneauLu,
  membre: MembreLu,
  reservees: readonly SeanceReservee[],
  instant: Date,
): RefusReservation | null {
  if (creneau.statut !== 'ouvert') {
    return { raison: 'creneau_annule', explication: 'Ce créneau est annulé.' };
  }
  if (estCommencee(creneau.debut, instant)) {
    return { raison: 'seance_commencee', explication: 'Cette séance a déjà commencé : elle ne se réserve plus.' };
  }
  if (!niveauPermis(membre, creneau.niveauRequis)) {
    const niveau = membre.niveau === null ? 'non défini' : LIBELLES_NIVEAU[membre.niveau];
    return {
      raison: 'niveau_insuffisant',
      explication: `Cette séance demande le niveau ${LIBELLES_NIVEAU[creneau.niveauRequis]} au minimum ; votre niveau est ${niveau}.`,
    };
  }
  if (reservees.some((seance) => seance.creneauId === creneau.id)) {
    return { raison: 'deja_reserve', explication: 'Vous avez déjà réservé cette séance.' };
  }
  if (placesRestantes(creneau.nombrePlaces, creneau.reservationsActives) === 0) {
    return { raison: 'complet', explication: 'Cette séance est complète.' };
  }
  const conflit = premierChevauchement(creneau, reservees);
  if (conflit !== undefined) {
    return {
      raison: 'chevauchement',
      explication: `Vous avez déjà une séance à ce moment-là : « ${conflit.titre} », ${decrireHoraire(conflit.debut, conflit.fin)}.`,
    };
  }
  return null;
}
