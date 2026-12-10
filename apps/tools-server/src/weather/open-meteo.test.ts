/**
 * Tests de l'appel à Open-Meteo, sans réseau : un faux `fetch` joue les réponses du service,
 * ses pannes et ses lenteurs.
 */
import { describe, expect, it } from 'vitest';
import { JEUX_METEO, reponseOpenMeteo, serieHoraire } from '../../tests/fixtures/meteo.js';
import { chargerPrevisions, construireAdresse, lireReponse } from './open-meteo.js';

const FREYR = { latitude: 50.22541, longitude: 4.89402 };
const SERIE = serieHoraire('2026-12-11T00:00:00Z', '2026-12-11T05:00:00Z', JEUX_METEO.beauTemps);

/** Réponse jouée par le faux service : une réponse HTTP, une erreur réseau, ou une attente sans fin. */
type Scenario = Response | Error | 'attendre';

/** Faux `fetch` qui joue les scénarios dans l'ordre et note chaque adresse appelée. */
function fauxFetch(scenarios: Scenario[]) {
  const appels: string[] = [];
  const appeler = async (entree: string | URL | Request, init?: RequestInit): Promise<Response> => {
    appels.push(String(entree));
    const scenario = scenarios.shift();
    if (scenario === undefined) {
      throw new Error('appel imprévu');
    }
    if (scenario instanceof Error) {
      throw scenario;
    }
    if (scenario === 'attendre') {
      return new Promise((_resolve, rejeter) => {
        init?.signal?.addEventListener('abort', () => rejeter(init.signal?.reason));
      });
    }
    return scenario;
  };
  return { fetch: appeler as typeof fetch, appels };
}

const reussite = () => Response.json(reponseOpenMeteo(SERIE));
const panne = (statut = 503) => new Response('panne', { status: statut });

function charger(scenarios: Scenario[], delaiMaxMs = 1_000) {
  const faux = fauxFetch(scenarios);
  const resultat = chargerPrevisions(FREYR, { delaiMaxMs, appelsMax: 3, joursDePrevision: 9, fetch: faux.fetch });
  return { resultat, appels: faux.appels };
}

describe('construireAdresse', () => {
  it('construit l’adresse d’Open-Meteo avec les seuls paramètres prévus', () => {
    const adresse = construireAdresse(FREYR, 9);
    expect(`${adresse.origin}${adresse.pathname}`).toBe('https://api.open-meteo.com/v1/forecast');
    expect(Object.fromEntries(adresse.searchParams)).toEqual({
      latitude: '50.22541',
      longitude: '4.89402',
      hourly: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m',
      temperature_unit: 'celsius',
      wind_speed_unit: 'kmh',
      precipitation_unit: 'mm',
      timeformat: 'unixtime',
      timezone: 'GMT',
      past_days: '1',
      forecast_days: '9',
    });
  });
});

describe('lireReponse', () => {
  it('transforme les séries d’Open-Meteo en heures', () => {
    const resultat = lireReponse(reponseOpenMeteo(SERIE));
    expect(resultat.ok).toBe(true);
    if (resultat.ok) {
      expect(resultat.heures).toHaveLength(6);
      expect(resultat.heures[0]).toEqual({
        instant: new Date('2026-12-11T00:00:00Z'),
        temperatureC: 15,
        humiditePourcent: 60,
        pluieMm: 0,
        ventKmh: 10,
      });
    }
  });

  it('garde une valeur absente comme null, sans l’inventer', () => {
    const donnees = reponseOpenMeteo(SERIE) as { hourly: { wind_speed_10m: (number | null)[] } };
    donnees.hourly.wind_speed_10m[2] = null;
    const resultat = lireReponse(donnees);
    expect(resultat.ok && resultat.heures[2]?.ventKmh).toBeNull();
  });

  it('refuse une réponse de forme inattendue', () => {
    expect(lireReponse({ error: true, reason: 'panne' }).ok).toBe(false);
    expect(lireReponse('pas du JSON attendu').ok).toBe(false);
  });

  it('refuse des valeurs impossibles : pluie négative, humidité au-dessus de 100 %', () => {
    const pluieNegative = reponseOpenMeteo(SERIE) as { hourly: { precipitation: number[] } };
    pluieNegative.hourly.precipitation[0] = -1;
    expect(lireReponse(pluieNegative).ok).toBe(false);

    const humiditeImpossible = reponseOpenMeteo(SERIE) as { hourly: { relative_humidity_2m: number[] } };
    humiditeImpossible.hourly.relative_humidity_2m[0] = 120;
    expect(lireReponse(humiditeImpossible).ok).toBe(false);
  });

  it('refuse des séries de longueurs différentes', () => {
    const donnees = reponseOpenMeteo(SERIE) as { hourly: { temperature_2m: number[] } };
    donnees.hourly.temperature_2m.pop();
    expect(lireReponse(donnees).ok).toBe(false);
  });
});

describe('chargerPrevisions', () => {
  it('rend les prévisions dès le premier appel réussi', async () => {
    const { resultat, appels } = charger([reussite()]);
    expect((await resultat).ok).toBe(true);
    expect(appels).toEqual([construireAdresse(FREYR, 9).href]);
  });

  it('réessaie après une panne du service (5xx) ou un refus pour surcharge (429)', async () => {
    const { resultat, appels } = charger([panne(503), panne(429), reussite()]);
    expect((await resultat).ok).toBe(true);
    expect(appels).toHaveLength(3);
  });

  it('réessaie après une erreur réseau', async () => {
    const { resultat, appels } = charger([new TypeError('fetch failed'), reussite()]);
    expect((await resultat).ok).toBe(true);
    expect(appels).toHaveLength(2);
  });

  it('s’arrête après 3 appels en échec : pas de prévision', async () => {
    const { resultat, appels } = charger([panne(), panne(), panne(), reussite()]);
    const final = await resultat;
    expect(final.ok).toBe(false);
    expect(!final.ok && final.raison).toContain('Open-Meteo injoignable');
    expect(appels).toHaveLength(3);
  });

  it('abandonne chaque appel trop lent, au bout du délai maximal', async () => {
    const { resultat, appels } = charger(['attendre', 'attendre', 'attendre'], 20);
    expect((await resultat).ok).toBe(false);
    expect(appels).toHaveLength(3);
  });

  it('ne réessaie pas une demande refusée (4xx) : la refaire ne changerait rien', async () => {
    const { resultat, appels } = charger([panne(400), reussite()]);
    expect((await resultat).ok).toBe(false);
    expect(appels).toHaveLength(1);
  });

  it('ne réessaie pas une réponse de forme inattendue', async () => {
    const { resultat, appels } = charger([Response.json({ inattendu: true }), reussite()]);
    expect((await resultat).ok).toBe(false);
    expect(appels).toHaveLength(1);
  });
});
