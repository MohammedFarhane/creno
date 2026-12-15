/**
 * Mise en forme des dates, heures et nombres pour l'écran, en français de Belgique.
 * Les heures sont toujours celles de Bruxelles, quel que soit le fuseau de l'ordinateur.
 * `Intl` est fourni par le navigateur : aucune dépendance à ajouter.
 */
import { FUSEAU_HORAIRE } from '@creno/shared';

const formatJour = new Intl.DateTimeFormat('fr-BE', {
  timeZone: FUSEAU_HORAIRE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

const formatHeure = new Intl.DateTimeFormat('fr-BE', {
  timeZone: FUSEAU_HORAIRE,
  hour: '2-digit',
  minute: '2-digit',
});

const formatNombre = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 1 });

const formatDollars = new Intl.NumberFormat('fr-BE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** Un jour du calendrier, donné au format AAAA-MM-JJ : « lundi 14 décembre ». */
export function formaterJour(jour: string): string {
  // Midi UTC tombe le même jour à Bruxelles, en hiver comme en été.
  return formatJour.format(new Date(`${jour}T12:00:00Z`));
}

/** Heure de Bruxelles d'une date ISO : « 18:30 ». */
export function formaterHeure(iso: string): string {
  return formatHeure.format(new Date(iso));
}

/**
 * Jour et horaires d'une séance : « samedi 12 décembre, 10:00 – 16:00 ».
 * Une séance qui finit un autre jour donne les deux jours.
 */
export function formaterPlage(debut: string, fin: string): string {
  const jourDebut = formatJour.format(new Date(debut));
  const jourFin = formatJour.format(new Date(fin));
  if (jourDebut === jourFin) {
    return `${jourDebut}, ${formaterHeure(debut)} – ${formaterHeure(fin)}`;
  }
  return `${jourDebut}, ${formaterHeure(debut)} – ${jourFin}, ${formaterHeure(fin)}`;
}

/** Nombre à la française, une décimale au plus : « 1,2 », et les milliers séparés : « 156 227 ». */
export function formaterNombre(valeur: number): string {
  return formatNombre.format(valeur);
}

/**
 * Montant en dollars, de deux à quatre décimales : « 2,00 $ », « 0,0362 $ ».
 * Quatre décimales suffisent à voir le coût d'une journée de démonstration, qui reste sous le dollar.
 */
export function formaterDollars(valeur: number): string {
  return `${formatDollars.format(valeur)} $`;
}
