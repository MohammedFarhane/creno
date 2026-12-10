/**
 * Règle métier : verdict météo d'une séance en extérieur, et critère en cause.
 * SPEC.md, « Météo dans le chat », et consignes CS-5 du club. Le code rend le verdict ; le modèle l'explique.
 * Les prévisions arrivent déjà chargées (dossier weather/) : ce fichier ne fait aucun appel réseau.
 */
import type { CritereMeteo, Espace, MeteoAffichee, Previsions } from '@creno/shared';
import type { SeuilsMeteo } from '../config/settings.js';
import type { Periode } from './chevauchement.js';

const MS_PAR_HEURE = 3_600_000;
const MS_PAR_JOUR = 86_400_000;

/** Prévision d'une heure pleine, telle qu'Open-Meteo la donne. Une valeur absente vaut null. */
export interface HeureMeteo {
  /** Heure pleine, par exemple 10:00:00 en temps universel. */
  readonly instant: Date;
  /** Température à cet instant (°C). */
  readonly temperatureC: number | null;
  /** Humidité de l'air à cet instant (%). */
  readonly humiditePourcent: number | null;
  /** Pluie tombée pendant l'heure qui **précède** `instant` (mm), comme le définit Open-Meteo. */
  readonly pluieMm: number | null;
  /** Vent à cet instant (km/h). */
  readonly ventKmh: number | null;
}

/**
 * Dit si un espace est en extérieur (SPEC.md, « Entrées ») : mur extérieur et falaise.
 * Seules les séances en extérieur reçoivent un verdict météo ; la salle est à l'abri.
 */
export function estExterieur(espace: Espace): boolean {
  return espace === 'mur_exterieur' || espace === 'falaise';
}

/** Verdict quand la météo n'est pas connue : rien n'est inventé. */
const METEO_INCONNUE: MeteoAffichee = { verdict: 'inconnue', critereEnCause: null, previsions: null };

/**
 * Dit si une séance commence trop loin pour une prévision fiable : strictement plus de
 * `horizonJours` jours après l'instant présent.
 */
export function estTropLointaine(debut: Date, maintenant: Date, horizonJours: number): boolean {
  return debut.getTime() - maintenant.getTime() > horizonJours * MS_PAR_JOUR;
}

/**
 * Juge la météo d'une séance en extérieur.
 *
 * Heures examinées, pour une séance de 10 h à 12 h :
 * - température, humidité et vent à 10 h, 11 h et 12 h (chaque heure pleine, du début à la fin) ;
 * - pluie pendant la séance : valeurs de 11 h et 12 h, qui couvrent 10 h-11 h et 11 h-12 h ;
 * - pluie des 24 h précédentes : les 24 valeurs de 11 h la veille à 10 h, qui couvrent 10 h la veille à 10 h.
 * Une séance qui ne commence pas à l'heure pile est élargie aux heures pleines qui l'entourent.
 *
 * Si une seule de ces valeurs manque, le verdict est « inconnue » : le code ne devine jamais.
 *
 * @param seance début et fin de la séance.
 * @param heures prévisions heure par heure, ou null si Open-Meteo n'a pas répondu.
 * @param maintenant instant présent, lu une seule fois dans l'horloge par l'outil.
 * @param seuils seuils météo (ceux de `settings.ts`, ou le jeu fixe des tests).
 * @param horizonJours au-delà, la séance est « trop lointaine » pour une prévision.
 */
export function jugerMeteo(
  seance: Periode,
  heures: readonly HeureMeteo[] | null,
  maintenant: Date,
  seuils: SeuilsMeteo,
  horizonJours: number,
): MeteoAffichee {
  if (estTropLointaine(seance.debut, maintenant, horizonJours)) {
    return { verdict: 'trop_lointaine', critereEnCause: null, previsions: null };
  }
  if (heures === null) {
    return METEO_INCONNUE;
  }

  const parInstant = new Map(heures.map((heure) => [heure.instant.getTime(), heure]));
  const premiere = Math.floor(seance.debut.getTime() / MS_PAR_HEURE) * MS_PAR_HEURE;
  const derniere = Math.ceil(seance.fin.getTime() / MS_PAR_HEURE) * MS_PAR_HEURE;

  const temperatures = lireSerie(parInstant, premiere, derniere, 'temperatureC');
  const humidites = lireSerie(parInstant, premiere, derniere, 'humiditePourcent');
  const vents = lireSerie(parInstant, premiere, derniere, 'ventKmh');
  const pluiesSeance = lireSerie(parInstant, premiere + MS_PAR_HEURE, derniere, 'pluieMm');
  const pluies24h = lireSerie(parInstant, premiere - 23 * MS_PAR_HEURE, premiere, 'pluieMm');
  if (temperatures === null || humidites === null || vents === null || pluiesSeance === null || pluies24h === null) {
    return METEO_INCONNUE;
  }

  // Valeurs extrêmes : chaque heure respecte une limite si la valeur la plus défavorable la respecte.
  const previsions: Previsions = {
    temperatureMinC: Math.min(...temperatures),
    temperatureMaxC: Math.max(...temperatures),
    pluieSeanceMm: Math.max(...pluiesSeance),
    pluie24hAvantMm: arrondirAuDixieme(pluies24h.reduce((total, pluie) => total + pluie, 0)),
    humiditeMaxPourcent: Math.max(...humidites),
    ventMaxKmh: Math.max(...vents),
  };
  const critereEnCause = premierCritereEnCause(previsions, seuils);
  return { verdict: critereEnCause === null ? 'bonne' : 'mauvaise', critereEnCause, previsions };
}

/**
 * Renvoie le premier critère non respecté, dans l'ordre du tableau de la SPEC (pluie d'abord), ou null.
 *
 * Pluie : il faut rester strictement sous la limite (« moins de »).
 * Température, humidité, vent : la limite elle-même est permise (« au maximum », « de 5 à 28 °C »).
 */
export function premierCritereEnCause(previsions: Previsions, seuils: SeuilsMeteo): CritereMeteo | null {
  if (previsions.pluieSeanceMm >= seuils.pluieSeanceMaxMmParHeure) {
    return 'pluie_seance';
  }
  if (previsions.pluie24hAvantMm >= seuils.pluie24hMaxMm) {
    return 'pluie_24h';
  }
  if (previsions.temperatureMinC < seuils.temperatureMinC || previsions.temperatureMaxC > seuils.temperatureMaxC) {
    return 'temperature';
  }
  if (previsions.humiditeMaxPourcent > seuils.humiditeMaxPourcent) {
    return 'humidite';
  }
  if (previsions.ventMaxKmh > seuils.ventMaxKmh) {
    return 'vent';
  }
  return null;
}

/**
 * Lit une valeur par heure pleine, de `de` à `a` compris (millisecondes depuis 1970).
 * @returns les valeurs, ou null si une heure manque ou n'a pas de valeur.
 */
function lireSerie(
  parInstant: ReadonlyMap<number, HeureMeteo>,
  de: number,
  a: number,
  champ: 'temperatureC' | 'humiditePourcent' | 'pluieMm' | 'ventKmh',
): number[] | null {
  const valeurs: number[] = [];
  for (let instant = de; instant <= a; instant += MS_PAR_HEURE) {
    const valeur = parInstant.get(instant)?.[champ];
    if (valeur === undefined || valeur === null) {
      return null;
    }
    valeurs.push(valeur);
  }
  return valeurs;
}

/**
 * Arrondit au dixième, la précision des valeurs d'Open-Meteo.
 * Sans cela, une somme comme 0,3 + 0,3 + 0,4 donnerait 0,9999… et passerait sous la limite de 1 mm.
 */
function arrondirAuDixieme(valeur: number): number {
  return Math.round(valeur * 10) / 10;
}
