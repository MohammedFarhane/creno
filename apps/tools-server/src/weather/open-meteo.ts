/**
 * Appel à Open-Meteo : prévisions heure par heure pour des coordonnées.
 * L'adresse est construite ici, par le code, jamais à partir d'un texte du modèle (SPEC.md, « Garde-fous écartés »).
 * Délai maximal, nombre d'appels limité, réponse vérifiée par Zod : en cas de problème, le résultat dit
 * « pas de prévision », et le verdict sera « météo inconnue ».
 */
import * as z from 'zod';
import { messageDErreur } from '@creno/server-kit';
import type { HeureMeteo } from '../rules/meteo.js';

/** Adresse de l'API de prévision d'Open-Meteo (https://open-meteo.com/en/docs). */
export const ADRESSE_OPEN_METEO = 'https://api.open-meteo.com/v1/forecast';

/** Position d'un site, en degrés décimaux. */
export interface Coordonnees {
  readonly latitude: number;
  readonly longitude: number;
}

/** Résultat d'un chargement : les heures, ou la raison de l'échec (pour le journal). */
export type ResultatPrevisions =
  | { readonly ok: true; readonly heures: HeureMeteo[] }
  | { readonly ok: false; readonly raison: string };

/** Réglages d'un chargement. Les valeurs viennent de `settings.ts`. */
export interface OptionsOpenMeteo {
  /** Délai maximal d'un appel, en millisecondes. */
  readonly delaiMaxMs: number;
  /** Nombre d'appels au total, premier essai compris. */
  readonly appelsMax: number;
  /** Jours de prévision demandés, à partir d'aujourd'hui 0 h (temps universel). */
  readonly joursDePrevision: number;
  /** Fonction d'appel HTTP : le `fetch` de Node.js, remplacé par une fausse dans les tests. */
  readonly fetch?: typeof fetch;
}

/**
 * Construit l'adresse de la demande.
 *
 * - Heures en secondes depuis 1970, en temps universel (`timeformat=unixtime`, `timezone=GMT`) :
 *   aucune heure locale à interpréter, donc aucune erreur au changement d'heure.
 * - La veille comprise (`past_days=1`), pour la pluie des 24 h avant une séance matinale.
 * - Vent en km/h, pluie en mm, température en °C (unités par défaut, écrites ici pour être sûr).
 */
export function construireAdresse(coordonnees: Coordonnees, joursDePrevision: number): URL {
  const adresse = new URL(ADRESSE_OPEN_METEO);
  adresse.searchParams.set('latitude', coordonnees.latitude.toFixed(5));
  adresse.searchParams.set('longitude', coordonnees.longitude.toFixed(5));
  adresse.searchParams.set('hourly', 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m');
  adresse.searchParams.set('temperature_unit', 'celsius');
  adresse.searchParams.set('wind_speed_unit', 'kmh');
  adresse.searchParams.set('precipitation_unit', 'mm');
  adresse.searchParams.set('timeformat', 'unixtime');
  adresse.searchParams.set('timezone', 'GMT');
  adresse.searchParams.set('past_days', '1');
  adresse.searchParams.set('forecast_days', String(joursDePrevision));
  return adresse;
}

/** Forme attendue de la réponse. Les autres champs envoyés par Open-Meteo sont ignorés. */
const reponseSchema = z.object({
  hourly: z.object({
    time: z.array(z.int()),
    temperature_2m: z.array(z.number().nullable()),
    relative_humidity_2m: z.array(z.number().min(0).max(100).nullable()),
    precipitation: z.array(z.number().nonnegative().nullable()),
    wind_speed_10m: z.array(z.number().nonnegative().nullable()),
  }),
});

/**
 * Transforme la réponse d'Open-Meteo en une liste d'heures.
 * @returns un échec si la forme est inattendue ou si les séries n'ont pas la même longueur.
 */
export function lireReponse(donnees: unknown): ResultatPrevisions {
  const resultat = reponseSchema.safeParse(donnees);
  if (!resultat.success) {
    return { ok: false, raison: 'réponse d’Open-Meteo de forme inattendue' };
  }
  const series = resultat.data.hourly;
  const longueur = series.time.length;
  const autres = [series.temperature_2m, series.relative_humidity_2m, series.precipitation, series.wind_speed_10m];
  if (autres.some((serie) => serie.length !== longueur)) {
    return { ok: false, raison: 'séries d’Open-Meteo de longueurs différentes' };
  }
  const heures = series.time.map((secondes, i) => ({
    instant: new Date(secondes * 1000),
    temperatureC: series.temperature_2m[i] ?? null,
    humiditePourcent: series.relative_humidity_2m[i] ?? null,
    pluieMm: series.precipitation[i] ?? null,
    ventKmh: series.wind_speed_10m[i] ?? null,
  }));
  return { ok: true, heures };
}

/** Issue d'un appel : réussite, échec passager (on réessaie) ou échec définitif. */
type IssueAppel =
  | { readonly type: 'reponse'; readonly resultat: ResultatPrevisions }
  | { readonly type: 'passager'; readonly raison: string };

/**
 * Charge les prévisions d'Open-Meteo pour des coordonnées.
 *
 * On réessaie seulement un échec passager : réseau, délai dépassé, serveur en panne (5xx) ou trop
 * sollicité (429). Une erreur 4xx vient de notre demande : la refaire à l'identique ne changerait rien.
 * Il n'y a pas de pause entre deux appels : au pire, l'attente est de `appelsMax` × `delaiMaxMs`.
 */
export async function chargerPrevisions(
  coordonnees: Coordonnees,
  options: OptionsOpenMeteo,
): Promise<ResultatPrevisions> {
  const adresse = construireAdresse(coordonnees, options.joursDePrevision);
  const raisons: string[] = [];
  for (let appel = 1; appel <= options.appelsMax; appel += 1) {
    const issue = await appelerUneFois(adresse, options);
    if (issue.type === 'reponse') {
      return issue.resultat;
    }
    raisons.push(`appel ${appel} : ${issue.raison}`);
  }
  return { ok: false, raison: `Open-Meteo injoignable (${raisons.join(' ; ')})` };
}

/** Un seul appel, limité dans le temps. La lecture du corps de la réponse compte dans le délai. */
async function appelerUneFois(adresse: URL, options: OptionsOpenMeteo): Promise<IssueAppel> {
  const appeler = options.fetch ?? fetch;
  try {
    const reponse = await appeler(adresse, { signal: AbortSignal.timeout(options.delaiMaxMs) });
    if (reponse.status >= 500 || reponse.status === 429) {
      return { type: 'passager', raison: `HTTP ${reponse.status}` };
    }
    if (!reponse.ok) {
      return { type: 'reponse', resultat: { ok: false, raison: `Open-Meteo a refusé la demande (HTTP ${reponse.status})` } };
    }
    return { type: 'reponse', resultat: lireReponse(await reponse.json()) };
  } catch (erreur) {
    // Réseau coupé, délai dépassé ou corps illisible.
    return { type: 'passager', raison: messageDErreur(erreur) };
  }
}
