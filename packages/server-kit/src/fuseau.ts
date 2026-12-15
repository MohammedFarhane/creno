/**
 * Fuseau horaire de Créno : Europe/Brussels (SPEC.md, « Gestion des erreurs et limites d'exécution »).
 * Le code compare des instants en temps universel ; ces fonctions traduisent vers l'heure de Bruxelles
 * (dates montrées au modèle et aux personnes) et inversement (jours « de minuit à minuit »).
 * Aucune ne lit l'heure : l'instant présent vient toujours de l'horloge.
 */

// Fuseau horaire de toutes les dates de Créno, défini dans @creno/shared pour que le front l'utilise aussi.
import { FUSEAU_HORAIRE } from '@creno/shared';

const MS_PAR_JOUR = 86_400_000;

/**
 * Découpe un instant en date et heure de Bruxelles, avec le décalage (« GMT+01:00 »). La langue « en-CA » donne
 * des chiffres latins et des nombres sur deux chiffres ; toute langue qui fait de même conviendrait.
 */
const formatParties = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSEAU_HORAIRE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  timeZoneName: 'longOffset',
});

/** Jour et mois en toutes lettres, en français : « dimanche 13 décembre 2026 ». */
const formatJour = new Intl.DateTimeFormat('fr-BE', {
  timeZone: FUSEAU_HORAIRE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function parties(instant: Date): Record<string, string> {
  return Object.fromEntries(formatParties.formatToParts(instant).map((partie) => [partie.type, partie.value]));
}

/** Décalage de Bruxelles à cet instant : « +01:00 » en hiver, « +02:00 » en été. */
export function decalageBruxelles(instant: Date): string {
  const nom = parties(instant).timeZoneName ?? 'GMT';
  return nom === 'GMT' ? '+00:00' : nom.replace('GMT', '');
}

/**
 * Écrit un instant en heure de Bruxelles, au format ISO 8601 avec décalage : « 2026-12-13T10:00:00+01:00 ».
 * C'est la forme donnée au modèle : il lit directement l'heure locale, sans conversion à faire (ni à rater).
 */
export function versIsoBruxelles(instant: Date): string {
  const p = parties(instant);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${decalageBruxelles(instant)}`;
}

/** Jour de Bruxelles d'un instant : « 2026-12-13 ». */
export function jourBruxelles(instant: Date): string {
  const p = parties(instant);
  return `${p.year}-${p.month}-${p.day}`;
}

/**
 * Heure de Bruxelles d'un instant, au format HH:MM : « 18:00 ». Avec `jourBruxelles`, elle redonne le jour et l'heure
 * qu'`instantBruxelles` attend : de quoi garder l'heure d'un créneau quand le responsable n'en change que le jour.
 */
export function heureBruxelles(instant: Date): string {
  const p = parties(instant);
  return `${p.hour}:${p.minute}`;
}

/**
 * Instant de minuit, heure de Bruxelles, au début du jour donné : un raccourci d'`instantBruxelles(jour, '00:00')`.
 *
 * @param jour date au format « AAAA-MM-JJ ».
 */
export function debutDuJourBruxelles(jour: string): Date {
  return instantBruxelles(jour, '00:00');
}

/**
 * Instant d'une heure de Bruxelles, un jour donné : (« 2026-12-15 », « 18:00 ») donne 17:00 en temps universel,
 * (« 2027-03-28 », « 10:00 ») donne 08:00, car l'heure d'été a commencé à 3 h ce jour-là.
 * Le décalage est lu pour ce jour-là : un simple ajout d'heures à minuit se tromperait d'une heure
 * les jours de changement d'heure.
 *
 * @param heure au format « HH:MM », sur 24 heures.
 */
export function instantBruxelles(jour: string, heure: string): Date {
  // On essaie d'abord l'heure d'hiver (+01:00), puis on relit le vrai décalage de Bruxelles à ce moment-là.
  // Le changement d'heure a lieu la nuit, à 2 h ou 3 h : l'essai tombe donc du bon côté du changement.
  const essai = new Date(`${jour}T${heure}:00+01:00`);
  return new Date(`${jour}T${heure}:00${decalageBruxelles(essai)}`);
}

/** Jour de la semaine d'une date du calendrier : 0 pour dimanche, 1 pour lundi… 6 pour samedi. */
export function jourDeLaSemaine(jour: string): number {
  return new Date(`${jour}T12:00:00Z`).getUTCDay();
}

/** Ajoute des jours à une date du calendrier : « 2026-12-29 » + 7 donne « 2027-01-05 ». */
export function ajouterJours(jour: string, jours: number): string {
  return new Date(Date.parse(`${jour}T12:00:00Z`) + jours * MS_PAR_JOUR).toISOString().slice(0, 10);
}

/** Nombre de jours du calendrier de `de` à `a` : de « 2026-12-01 » à « 2026-12-31 », 30. */
export function joursEntre(de: string, a: string): number {
  return Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / MS_PAR_JOUR);
}

/**
 * Décrit l'horaire d'une séance en français, heure de Bruxelles : « dimanche 13 décembre 2026, de 10:00 à 12:00 ».
 * Sert aux résumés écrits par le code, que la personne confirme.
 */
export function decrireHoraire(debut: Date, fin: Date): string {
  return `${formatJour.format(debut)}, de ${heureBruxelles(debut)} à ${heureBruxelles(fin)}`;
}
