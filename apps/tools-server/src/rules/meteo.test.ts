/**
 * Tests du verdict météo (SPEC.md, « Météo dans le chat », consignes CS-5).
 * Seuils et horizon viennent du jeu de réglages fixe des tests ; la météo est simulée.
 */
import { describe, expect, it } from 'vitest';
import { JEUX_METEO, modifierHeure, serieHoraire, type ValeursMeteo } from '../../tests/fixtures/meteo.js';
import { HORIZON_TEST_JOURS, SEUILS_METEO_TEST } from '../../tests/fixtures/reglages.js';
import { estTropLointaine, jugerMeteo, type HeureMeteo } from './meteo.js';

const MAINTENANT = new Date('2026-12-12T09:00:00+01:00');
/** Séance du dimanche 13 décembre, 10 h à 12 h à Bruxelles, soit 9 h à 11 h en temps universel. */
const SEANCE = { debut: new Date('2026-12-13T10:00:00+01:00'), fin: new Date('2026-12-13T12:00:00+01:00') };

/** Dix jours de prévisions, de la veille de MAINTENANT au 21 décembre, avec les valeurs d'un jeu. */
function serie(valeurs: ValeursMeteo = JEUX_METEO.beauTemps): HeureMeteo[] {
  return serieHoraire('2026-12-11T00:00:00Z', '2026-12-21T00:00:00Z', valeurs);
}

function juger(heures: readonly HeureMeteo[] | null, seance = SEANCE, maintenant = MAINTENANT) {
  return jugerMeteo(seance, heures, maintenant, SEUILS_METEO_TEST, HORIZON_TEST_JOURS);
}

describe('jeux de météo simulée', () => {
  it('beau temps : météo favorable, avec les valeurs extrêmes de la séance', () => {
    expect(juger(serie())).toEqual({
      verdict: 'bonne',
      critereEnCause: null,
      previsions: {
        temperatureMinC: 15,
        temperatureMaxC: 15,
        pluieSeanceMm: 0,
        pluie24hAvantMm: 0,
        humiditeMaxPourcent: 60,
        ventMaxKmh: 10,
      },
    });
  });

  it('pluie : météo à risque, à cause de la pluie pendant la séance', () => {
    expect(juger(serie(JEUX_METEO.pluie))).toMatchObject({ verdict: 'mauvaise', critereEnCause: 'pluie_seance' });
  });

  it('vent fort : météo à risque, à cause du vent', () => {
    expect(juger(serie(JEUX_METEO.ventFort))).toMatchObject({ verdict: 'mauvaise', critereEnCause: 'vent' });
  });

  it('pas de prévision (Open-Meteo en panne) : météo inconnue, rien n’est inventé', () => {
    expect(juger(null)).toEqual({ verdict: 'inconnue', critereEnCause: null, previsions: null });
  });
});

describe('valeurs manquantes', () => {
  it('une heure absente de la série donne une météo inconnue', () => {
    const sansDixHeures = serie().filter((heure) => heure.instant.toISOString() !== '2026-12-13T10:00:00.000Z');
    expect(juger(sansDixHeures).verdict).toBe('inconnue');
  });

  it('une valeur nulle donne une météo inconnue', () => {
    const heures = modifierHeure(serie(), '2026-12-13T10:00:00Z', { humiditePourcent: null });
    expect(juger(heures).verdict).toBe('inconnue');
  });
});

describe('horizon de prévision', () => {
  it('au-delà de 7 jours, la séance est trop lointaine, même sans prévision', () => {
    const loin = { debut: new Date('2026-12-19T09:01:00+01:00'), fin: new Date('2026-12-19T11:00:00+01:00') };
    expect(juger(null, loin)).toEqual({ verdict: 'trop_lointaine', critereEnCause: null, previsions: null });
  });

  it('à exactement 7 jours, la séance est encore jugée', () => {
    const limite = { debut: new Date('2026-12-19T09:00:00+01:00'), fin: new Date('2026-12-19T11:00:00+01:00') };
    expect(estTropLointaine(limite.debut, MAINTENANT, 7)).toBe(false);
    expect(juger(serie(), limite).verdict).toBe('bonne');
  });
});

describe('limites de chaque critère', () => {
  /** La séance avec une valeur changée à 11 h, heure de Bruxelles (10 h en temps universel). */
  function avecOnzeHeures(changements: Partial<Omit<HeureMeteo, 'instant'>>) {
    return juger(modifierHeure(serie(), '2026-12-13T10:00:00Z', changements));
  }

  it('pluie pendant la séance : 0,1 mm en une heure suffit à la refuser', () => {
    expect(avecOnzeHeures({ pluieMm: 0.1 })).toMatchObject({ verdict: 'mauvaise', critereEnCause: 'pluie_seance' });
  });

  it('température : 5 °C et 28 °C sont permis, 4,9 °C et 28,1 °C non', () => {
    expect(avecOnzeHeures({ temperatureC: 5 }).verdict).toBe('bonne');
    expect(avecOnzeHeures({ temperatureC: 28 }).verdict).toBe('bonne');
    expect(avecOnzeHeures({ temperatureC: 4.9 }).critereEnCause).toBe('temperature');
    expect(avecOnzeHeures({ temperatureC: 28.1 }).critereEnCause).toBe('temperature');
  });

  it('humidité : 80 % est permis, 81 % non', () => {
    expect(avecOnzeHeures({ humiditePourcent: 80 }).verdict).toBe('bonne');
    expect(avecOnzeHeures({ humiditePourcent: 81 }).critereEnCause).toBe('humidite');
  });

  it('vent : 30 km/h est permis, 30,1 km/h non', () => {
    expect(avecOnzeHeures({ ventKmh: 30 }).verdict).toBe('bonne');
    expect(avecOnzeHeures({ ventKmh: 30.1 }).critereEnCause).toBe('vent');
  });

  it('plusieurs critères en cause : la pluie est citée d’abord, dans l’ordre de la SPEC', () => {
    expect(avecOnzeHeures({ pluieMm: 2, ventKmh: 60 }).critereEnCause).toBe('pluie_seance');
  });
});

describe('heures examinées', () => {
  it('la pluie de l’heure qui finit au début de la séance compte dans les 24 h, pas dans la séance', () => {
    // La valeur de 9 h (temps universel) couvre 8 h-9 h : la séance commence à 9 h.
    const resultat = juger(modifierHeure(serie(), '2026-12-13T09:00:00Z', { pluieMm: 0.5 }));
    expect(resultat).toMatchObject({ verdict: 'bonne' });
    expect(resultat.previsions).toMatchObject({ pluieSeanceMm: 0, pluie24hAvantMm: 0.5 });
  });

  it('la pluie de la dernière heure de la séance compte', () => {
    // La valeur de 11 h (temps universel) couvre 10 h-11 h, la dernière heure de la séance.
    const resultat = juger(modifierHeure(serie(), '2026-12-13T11:00:00Z', { pluieMm: 0.2 }));
    expect(resultat.critereEnCause).toBe('pluie_seance');
  });

  it('pluie sur 24 h : dix heures à 0,1 mm font 1 mm, et la séance est refusée', () => {
    let heures = serie();
    for (let heure = 0; heure < 10; heure += 1) {
      heures = modifierHeure(heures, `2026-12-12T${String(10 + heure).padStart(2, '0')}:00:00Z`, { pluieMm: 0.1 });
    }
    expect(juger(heures)).toMatchObject({ verdict: 'mauvaise', critereEnCause: 'pluie_24h' });
  });

  it('pluie sur 24 h : neuf heures à 0,1 mm font 0,9 mm, la séance passe', () => {
    let heures = serie();
    for (let heure = 0; heure < 9; heure += 1) {
      heures = modifierHeure(heures, `2026-12-12T${String(10 + heure).padStart(2, '0')}:00:00Z`, { pluieMm: 0.1 });
    }
    expect(juger(heures).previsions?.pluie24hAvantMm).toBe(0.9);
    expect(juger(heures).verdict).toBe('bonne');
  });

  it('la pluie tombée plus de 24 h avant la séance ne compte pas', () => {
    // La valeur de 9 h la veille couvre 8 h-9 h la veille : juste avant la fenêtre de 24 h.
    expect(juger(modifierHeure(serie(), '2026-12-12T09:00:00Z', { pluieMm: 5 })).verdict).toBe('bonne');
    // La valeur de 10 h la veille couvre 9 h-10 h la veille : dans la fenêtre.
    expect(juger(modifierHeure(serie(), '2026-12-12T10:00:00Z', { pluieMm: 5 })).critereEnCause).toBe('pluie_24h');
  });

  it('une séance qui ne commence pas à l’heure pile est élargie aux heures pleines qui l’entourent', () => {
    const decalee = { debut: new Date('2026-12-13T10:30:00+01:00'), fin: new Date('2026-12-13T11:15:00+01:00') };
    // Fin à 11 h 15 à Bruxelles : l'heure pleine suivante, 12 h (11 h en temps universel), est examinée.
    const heures = modifierHeure(serie(), '2026-12-13T11:00:00Z', { ventKmh: 45 });
    expect(juger(heures, decalee).critereEnCause).toBe('vent');
  });
});
