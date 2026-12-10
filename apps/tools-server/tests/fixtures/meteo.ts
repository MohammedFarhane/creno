/**
 * Météo simulée des tests (SPEC.md, « Conditions de test ») : jeux de prévisions fixes, toutes valeurs
 * figées, humidité comprise. Le cas « pas de prévision » se simule par une panne d'Open-Meteo.
 */
import type { HeureMeteo } from '../../src/rules/meteo.js';

const MS_PAR_HEURE = 3_600_000;

/** Valeurs d'une heure. */
export interface ValeursMeteo {
  readonly temperatureC: number;
  readonly humiditePourcent: number;
  readonly pluieMm: number;
  readonly ventKmh: number;
}

/** Les jeux de prévisions fixes. Chaque jeu ne viole qu'un seul critère, ou aucun. */
export const JEUX_METEO = {
  beauTemps: { temperatureC: 15, humiditePourcent: 60, pluieMm: 0, ventKmh: 10 },
  pluie: { temperatureC: 12, humiditePourcent: 75, pluieMm: 0.5, ventKmh: 10 },
  ventFort: { temperatureC: 15, humiditePourcent: 60, pluieMm: 0, ventKmh: 45 },
} as const satisfies Record<string, ValeursMeteo>;

/** Série d'heures pleines, de `de` à `a` compris, toutes avec les mêmes valeurs. */
export function serieHoraire(de: string, a: string, valeurs: ValeursMeteo): HeureMeteo[] {
  const heures: HeureMeteo[] = [];
  for (let instant = Date.parse(de); instant <= Date.parse(a); instant += MS_PAR_HEURE) {
    heures.push({ instant: new Date(instant), ...valeurs });
  }
  return heures;
}

/** Copie de la série où l'heure donnée reçoit d'autres valeurs (null pour une valeur absente). */
export function modifierHeure(
  heures: readonly HeureMeteo[],
  instant: string,
  changements: Partial<Omit<HeureMeteo, 'instant'>>,
): HeureMeteo[] {
  const cible = Date.parse(instant);
  return heures.map((heure) => (heure.instant.getTime() === cible ? { ...heure, ...changements } : heure));
}

/** La même série, au format de la réponse d'Open-Meteo (heures en secondes depuis 1970). */
export function reponseOpenMeteo(heures: readonly HeureMeteo[]): unknown {
  return {
    latitude: 50.225,
    longitude: 4.894,
    utc_offset_seconds: 0,
    timezone: 'GMT',
    hourly_units: { time: 'unixtime', temperature_2m: '°C' },
    hourly: {
      time: heures.map((heure) => heure.instant.getTime() / 1000),
      temperature_2m: heures.map((heure) => heure.temperatureC),
      relative_humidity_2m: heures.map((heure) => heure.humiditePourcent),
      precipitation: heures.map((heure) => heure.pluieMm),
      wind_speed_10m: heures.map((heure) => heure.ventKmh),
    },
  };
}

/** Source de météo simulée pour les tests des outils : un jeu fixe, ou une panne. Elle compte ses appels. */
export function sourceMeteoSimulee(jeu: ValeursMeteo | 'panne') {
  const source = {
    appels: 0,
    async previsions(): Promise<
      { readonly ok: true; readonly heures: HeureMeteo[] } | { readonly ok: false; readonly raison: string }
    > {
      source.appels += 1;
      return jeu === 'panne'
        ? { ok: false, raison: 'panne simulée' }
        : { ok: true, heures: serieHoraire('2026-12-11T00:00:00Z', '2026-12-22T00:00:00Z', jeu) };
    },
  };
  return source;
}
