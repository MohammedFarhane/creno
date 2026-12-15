/** Tests de la période de recherche de lister_creneaux (7 jours par défaut, 31 au plus). */
import { describe, expect, it } from 'vitest';
import { periodeDeRecherche } from './periode.js';

const MAINTENANT = new Date('2026-12-12T09:00:00+01:00');
const REGLAGE = { parDefautJours: 7, maxJours: 31 };

function periode(demande: { du?: string; au?: string }) {
  const resultat = periodeDeRecherche(demande, MAINTENANT, REGLAGE);
  return resultat.ok ? { debut: resultat.debut.toISOString(), fin: resultat.fin.toISOString() } : resultat;
}

describe('periodeDeRecherche', () => {
  it('sans date : de maintenant à 7 jours plus tard', () => {
    expect(periode({})).toEqual({ debut: '2026-12-12T08:00:00.000Z', fin: '2026-12-19T08:00:00.000Z' });
  });

  it('avec « du » seulement : 7 jours à partir de minuit ce jour-là, heure de Bruxelles', () => {
    expect(periode({ du: '2026-12-20' })).toEqual({ debut: '2026-12-19T23:00:00.000Z', fin: '2026-12-26T23:00:00.000Z' });
  });

  it('avec « du » et « au » : le jour « au » est compris', () => {
    expect(periode({ du: '2026-12-20', au: '2026-12-20' })).toEqual({
      debut: '2026-12-19T23:00:00.000Z',
      fin: '2026-12-20T23:00:00.000Z',
    });
  });

  it('avec « au » seulement : de maintenant jusqu’au soir du jour « au »', () => {
    expect(periode({ au: '2026-12-14' })).toEqual({ debut: '2026-12-12T08:00:00.000Z', fin: '2026-12-14T23:00:00.000Z' });
  });

  it('accepte 31 jours, refuse 32', () => {
    expect(periode({ du: '2027-01-01', au: '2027-01-31' })).toMatchObject({ debut: '2026-12-31T23:00:00.000Z' });
    expect(periode({ du: '2027-01-01', au: '2027-02-01' })).toEqual({
      ok: false,
      explication: 'La période demandée couvre 32 jours : 31 au plus par demande.',
    });
  });

  it('compte depuis aujourd’hui quand seul « au » est donné : du 12 décembre au 11 janvier, 31 jours', () => {
    expect(periode({ au: '2027-01-11' })).toMatchObject({ debut: '2026-12-12T08:00:00.000Z' });
    expect(periode({ au: '2027-01-12' })).toMatchObject({ ok: false });
  });

  it('refuse une fin avant le début', () => {
    expect(periode({ du: '2026-12-20', au: '2026-12-19' })).toEqual({
      ok: false,
      explication: 'La date de fin (au) est avant la date de début (du).',
    });
  });

  it('sans « du », refuse une fin déjà passée sans parler d’une date de début', () => {
    expect(periode({ au: '2026-12-11' })).toEqual({ ok: false, explication: 'La date de fin (au) est déjà passée.' });
  });
});
