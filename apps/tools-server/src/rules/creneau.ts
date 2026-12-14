/**
 * Règles d'un créneau ajouté, modifié ou annulé par le responsable (SPEC.md, « Le responsable et ses créneaux »
 * et « Types et espaces » ; décisions du 14 décembre 2026). Fonctions pures : elles ne lisent rien elles-mêmes.
 */
import { decrireHoraire } from '@creno/server-kit';
import { LIBELLES_NIVEAU, type Espace, type Niveau, type RaisonRefusCreneau, type StatutCreneau, type TypeCreneau } from '@creno/shared';
import { premierChevauchement, type Periode } from './chevauchement.js';
import { estCommencee } from './delais.js';
import { niveauSuffisant } from './niveau.js';

/** Refus d'une règle : la raison et son explication, écrites par le code. */
export interface RefusCreneau {
  readonly raison: RaisonRefusCreneau;
  readonly explication: string;
}

/** Un créneau tel qu'il sera après l'ajout ou la modification. */
export interface CreneauPrevu {
  readonly type: TypeCreneau;
  readonly espace: Espace;
  readonly debut: Date;
  readonly fin: Date;
  readonly nombrePlaces: number;
}

/**
 * Vérifie un créneau tel qu'il sera, dans cet ordre : une sortie a lieu seulement en falaise ; la fin vient
 * après le début ; la séance commence après maintenant ; il y a au moins autant de places que de réservations
 * actives (le responsable ne peut pas en retirer en dessous).
 *
 * @param reservationsActives 0 pour un ajout.
 * @returns le premier refus, ou null si le créneau est permis.
 */
export function verifierCreneauPrevu(prevu: CreneauPrevu, instant: Date, reservationsActives: number): RefusCreneau | null {
  if (prevu.type === 'sortie' && prevu.espace !== 'falaise') {
    return { raison: 'sortie_hors_falaise', explication: 'Une sortie a lieu seulement en falaise : choisis un lieu en falaise, ou un autre type.' };
  }
  if (prevu.fin <= prevu.debut) {
    return { raison: 'horaires_invalides', explication: 'L’heure de fin doit venir après l’heure de début, le même jour.' };
  }
  if (estCommencee(prevu.debut, instant)) {
    return { raison: 'debut_passe', explication: 'Cette séance commencerait avant maintenant : choisis un jour et une heure à venir.' };
  }
  if (prevu.nombrePlaces < reservationsActives) {
    return {
      raison: 'places_insuffisantes',
      explication: `Ce créneau a déjà ${reservationsActives} réservations : il lui faut au moins ${reservationsActives} places.`,
    };
  }
  return null;
}

/**
 * Un créneau existant peut-il encore être modifié ou annulé ? Pas s'il est annulé, ni s'il a commencé.
 * @returns le refus, ou null.
 */
export function verifierCreneauModifiable(creneau: { readonly statut: StatutCreneau; readonly debut: Date }, instant: Date): RefusCreneau | null {
  if (creneau.statut !== 'ouvert') {
    return { raison: 'creneau_annule', explication: 'Ce créneau est déjà annulé.' };
  }
  if (estCommencee(creneau.debut, instant)) {
    return { raison: 'seance_commencee', explication: 'Cette séance a déjà commencé.' };
  }
  return null;
}

/** Un inscrit, avec les autres séances qu'il a réservées. */
export interface InscritAVerifier {
  readonly nom: string;
  /** Vide pour le responsable inscrit : il n'a pas de niveau et réserve tout. */
  readonly niveau: Niveau | null;
  readonly autresSeances: readonly (Periode & { readonly titre: string })[];
}

/**
 * Inscrits qu'une modification rend non conformes : niveau trop bas pour le nouveau niveau requis, ou nouvel
 * horaire en même temps qu'une autre de leurs séances. Leur réservation est gardée ; le responsable est
 * seulement averti, avant le clic (décision du 14 décembre 2026).
 *
 * @param niveauRequis le niveau requis après la modification, s'il change ; sinon null.
 * @param horaire les horaires après la modification, s'ils changent ; sinon null.
 * @returns un avertissement par inscrit et par cause.
 */
export function avertissementsInscrits(
  inscrits: readonly InscritAVerifier[],
  niveauRequis: Niveau | null,
  horaire: Periode | null,
): string[] {
  const avertissements: string[] = [];
  for (const inscrit of inscrits) {
    if (niveauRequis !== null && inscrit.niveau !== null && !niveauSuffisant(inscrit.niveau, niveauRequis)) {
      avertissements.push(
        `${inscrit.nom} a le niveau ${LIBELLES_NIVEAU[inscrit.niveau]}, en dessous du niveau ${LIBELLES_NIVEAU[niveauRequis]} : sa réservation est gardée.`,
      );
    }
    const conflit = horaire === null ? undefined : premierChevauchement(horaire, inscrit.autresSeances);
    if (conflit !== undefined) {
      avertissements.push(
        `${inscrit.nom} a déjà une séance à ce moment-là (« ${conflit.titre} », ${decrireHoraire(conflit.debut, conflit.fin)}) : sa réservation est gardée.`,
      );
    }
  }
  return avertissements;
}
