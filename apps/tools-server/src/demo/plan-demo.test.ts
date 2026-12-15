/**
 * Tests du plan des créneaux de démonstration : il couvre chaque cas exigé par la SPEC, quel que soit
 * le moment du lancement. SPEC.md, « Créneaux de démonstration ».
 */
import { ajouterJours, jourBruxelles } from '@creno/server-kit';
import { describe, expect, it } from 'vitest';
import { seChevauchent } from '../rules/chevauchement.js';
import { estExterieur, estTropLointaine } from '../rules/meteo.js';
import { planDeDemonstration, type CreneauDuPlan } from './plan-demo.js';

const SEMAINES = 4;
const HORIZON_JOURS = 7;
const UNE_HEURE = 3_600_000;

function plan(instant: string): CreneauDuPlan[] {
  return planDeDemonstration(new Date(instant), SEMAINES);
}

function cle(creneau: CreneauDuPlan): string {
  return `${creneau.debut.toISOString()} ${creneau.site} ${creneau.espace} ${creneau.titre}`;
}

const SAMEDI_9H = '2026-12-12T09:00:00+01:00';

describe('planDeDemonstration', () => {
  it('seulement des séances futures, sur les quatre semaines à venir, dans l’ordre', () => {
    const maintenant = new Date(SAMEDI_9H);
    const creneaux = plan(SAMEDI_9H);
    const dernierJour = ajouterJours(jourBruxelles(maintenant), SEMAINES * 7 - 1);
    expect(creneaux.every((c) => c.debut > maintenant && jourBruxelles(c.debut) <= dernierJour)).toBe(true);
    expect(creneaux.map((c) => c.debut.getTime())).toEqual(creneaux.map((c) => c.debut.getTime()).sort((a, b) => a - b));
  });

  it('lancé mardi à 19:00 : le cours du jour, commencé à 18:00, n’est pas prévu', () => {
    const creneaux = plan('2026-12-15T19:00:00+01:00');
    expect(creneaux.some((c) => c.titre === 'Cours d’initiation' && jourBruxelles(c.debut) === '2026-12-15')).toBe(false);
    expect(creneaux.some((c) => c.titre === 'Cours d’initiation' && jourBruxelles(c.debut) === '2026-12-22')).toBe(true);
  });

  it('couvre chaque cas exigé par la SPEC', () => {
    const maintenant = new Date(SAMEDI_9H);
    const creneaux = plan(SAMEDI_9H);
    // Une séance de chaque niveau.
    expect(new Set(creneaux.map((c) => c.niveauRequis))).toEqual(new Set(['debutant', 'intermediaire', 'professionnel']));
    // Un cours sur un mur extérieur.
    expect(creneaux.some((c) => c.type === 'cours' && c.espace === 'mur_exterieur')).toBe(true);
    // Une sortie dans chaque falaise.
    expect(new Set(creneaux.filter((c) => c.espace === 'falaise').map((c) => c.site))).toEqual(
      new Set(['Les Grands Malades', 'Rochers de Beez', 'Rochers de Freÿr']),
    );
    // Une séance dans moins de 24 h.
    expect(creneaux.some((c) => c.debut.getTime() - maintenant.getTime() < 24 * UNE_HEURE)).toBe(true);
    // Une séance en extérieur trop lointaine pour une prévision.
    expect(creneaux.some((c) => estExterieur(c.espace) && estTropLointaine(c.debut, maintenant, HORIZON_JOURS))).toBe(true);
  });

  it('un seul atelier à remplir : deux places, deux jours plus tard à midi', () => {
    const aRemplir = plan(SAMEDI_9H).filter((c) => c.aRemplir);
    expect(aRemplir).toHaveLength(1);
    expect(aRemplir[0]).toMatchObject({ nombrePlaces: 2, titre: 'Atelier nœuds et assurage' });
    expect(aRemplir[0]?.debut.toISOString()).toBe('2026-12-14T11:00:00.000Z');
  });

  for (const heure of ['00:00', '09:00', '17:59', '18:00', '19:00', '23:30']) {
    it(`lancé à ${heure} : la séance de dernière minute commence dans moins de 24 h, sans avoir commencé`, () => {
      const instant = `2026-12-15T${heure}:00+01:00`;
      const derniereMinute = plan(instant).filter((c) => c.titre === 'Séance de dernière minute');
      expect(derniereMinute).toHaveLength(1);
      const attente = (derniereMinute[0]?.debut.getTime() ?? 0) - new Date(instant).getTime();
      expect(attente).toBeGreaterThan(0);
      expect(attente).toBeLessThan(24 * UNE_HEURE);
    });
  }

  it('deux lancements le même jour donnent les mêmes séances (relance sans doublon)', () => {
    expect(plan('2026-12-12T08:00:00+01:00').map(cle)).toEqual(plan(SAMEDI_9H).map(cle));
  });

  it('la falaise d’un samedi ne dépend pas du jour du lancement, et change chaque semaine', () => {
    const sorties = (instant: string) =>
      plan(instant).filter((c) => c.espace === 'falaise').map((c) => [jourBruxelles(c.debut), c.site]);
    const depuisSamedi = new Map(sorties(SAMEDI_9H) as [string, string][]);
    const depuisMercredi = new Map(sorties('2026-12-16T09:00:00+01:00') as [string, string][]);
    expect(depuisMercredi.get('2026-12-19')).toBe(depuisSamedi.get('2026-12-19'));
    expect(depuisSamedi.get('2026-12-26')).not.toBe(depuisSamedi.get('2026-12-19'));
  });

  it('heure d’été : le cours du dimanche 28 mars 2027 reste à 10:00 à Bruxelles', () => {
    const cours = plan('2027-03-24T09:00:00+01:00').find(
      (c) => c.titre === 'Cours de perfectionnement' && jourBruxelles(c.debut) === '2027-03-28',
    );
    expect(cours?.debut.toISOString()).toBe('2027-03-28T08:00:00.000Z');
  });

  it('jamais deux séances en même temps au même lieu', () => {
    const creneaux = plan(SAMEDI_9H);
    for (const [i, a] of creneaux.entries()) {
      for (const b of creneaux.slice(i + 1)) {
        const memeLieu = a.site === b.site && a.espace === b.espace;
        expect(memeLieu && seChevauchent(a, b), `${cle(a)} / ${cle(b)}`).toBe(false);
      }
    }
  });
});
