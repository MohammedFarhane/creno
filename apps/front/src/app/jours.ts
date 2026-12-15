/**
 * Jours du calendrier, heure de Bruxelles, au format AAAA-MM-JJ : aujourd'hui, un jour plus tôt ou plus tard, et le
 * lundi d'une semaine.
 * C'est le seul endroit du front qui lit l'heure (CLAUDE.md, « Horloge ») : les tests la fixent avec `vi.setSystemTime`.
 */
import { FUSEAU_HORAIRE } from '@creno/shared';

const formatJourNumerique = new Intl.DateTimeFormat('fr-BE', {
  timeZone: FUSEAU_HORAIRE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Aujourd'hui à Bruxelles, par exemple « 2026-12-14 », quel que soit le fuseau de l'ordinateur. */
export function aujourdhui(): string {
  // Les morceaux (année, mois, jour) sont remis dans l'ordre AAAA-MM-JJ, quel que soit l'ordre de la langue.
  const morceaux = formatJourNumerique.formatToParts(new Date());
  const valeur = (type: string) => morceaux.find((morceau) => morceau.type === type)?.value;
  return `${valeur('year')}-${valeur('month')}-${valeur('day')}`;
}

/**
 * Le jour situé `nombre` jours après `jour` (avant, si `nombre` est négatif), au format AAAA-MM-JJ.
 * Le calcul se fait en UTC, qui n'a pas de changement d'heure : il ne peut pas sauter ni répéter un jour. Même
 * principe qu'`ajouterJours` de `packages/server-kit/src/fuseau.ts`, côté serveurs : partir de midi UTC.
 */
export function ajouterJours(jour: string, nombre: number): string {
  const date = new Date(`${jour}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + nombre);
  return date.toISOString().slice(0, 10);
}

/**
 * Le lundi de la semaine qui contient `jour`, au format AAAA-MM-JJ. Les semaines des pages vont du lundi au
 * dimanche (décision du 15 décembre 2026) : un dimanche appartient à la semaine qui a commencé six jours plus tôt.
 */
export function lundiDeLaSemaine(jour: string): string {
  const numero = new Date(`${jour}T12:00:00Z`).getUTCDay(); // 0 = dimanche, 1 = lundi, …, 6 = samedi
  const joursDepuisLundi = numero === 0 ? 6 : numero - 1;
  return ajouterJours(jour, -joursDepuisLundi);
}
