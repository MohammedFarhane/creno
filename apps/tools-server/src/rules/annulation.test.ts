/** Tests des règles d'annulation (SPEC.md, « Règles métier », Annuler et modifier), sans base de données. */
import { describe, expect, it } from 'vitest';
import type { ReservationLue } from '../db/requetes.js';
import { deciderAnnulation, raisonNonAnnulable } from './annulation.js';

const MAINTENANT = new Date('2026-12-12T09:00:00+01:00');
const DELAI = 24;

/** Réservation d'une séance qui commence à cette heure (Bruxelles, en hiver). */
function seance(debut: string, origine: 'membre' | 'office' = 'membre') {
  return { debut: new Date(`${debut}:00+01:00`), origine } as const;
}

describe('un membre', () => {
  it('annule une séance lointaine', () => {
    expect(raisonNonAnnulable(seance('2026-12-20T10:00'), MAINTENANT, false, DELAI)).toBeNull();
  });

  it('annule encore à exactement 24 h du début', () => {
    expect(raisonNonAnnulable(seance('2026-12-13T09:00'), MAINTENANT, false, DELAI)).toBeNull();
  });

  it('n’annule plus une minute après : délai dépassé', () => {
    expect(raisonNonAnnulable(seance('2026-12-13T08:59'), MAINTENANT, false, DELAI)).toBe('delai_depasse');
  });

  it('n’annule pas une séance commencée', () => {
    expect(raisonNonAnnulable(seance('2026-12-12T08:00'), MAINTENANT, false, DELAI)).toBe('seance_commencee');
  });

  it('annule une inscription d’office jusqu’au début de la séance', () => {
    expect(raisonNonAnnulable(seance('2026-12-12T18:00', 'office'), MAINTENANT, false, DELAI)).toBeNull();
    expect(raisonNonAnnulable(seance('2026-12-12T09:00', 'office'), MAINTENANT, false, DELAI)).toBe('seance_commencee');
  });
});

describe('le responsable', () => {
  it('n’est pas tenu par les 24 h : il annule la veille, et même une heure avant', () => {
    expect(raisonNonAnnulable(seance('2026-12-12T18:00'), MAINTENANT, true, DELAI)).toBeNull();
    expect(raisonNonAnnulable(seance('2026-12-12T10:00'), MAINTENANT, true, DELAI)).toBeNull();
  });

  it('n’annule pas non plus une séance commencée', () => {
    expect(raisonNonAnnulable(seance('2026-12-12T09:00'), MAINTENANT, true, DELAI)).toBe('seance_commencee');
  });
});

it('le délai vient du paramètre, pas d’une valeur écrite dans la règle', () => {
  // Lundi 8 h : 47 h après l'instant figé. Permis avec 24 h, refusé avec 48 h.
  expect(raisonNonAnnulable(seance('2026-12-14T08:00'), MAINTENANT, false, 24)).toBeNull();
  expect(raisonNonAnnulable(seance('2026-12-14T08:00'), MAINTENANT, false, 48)).toBe('delai_depasse');
});

// --- deciderAnnulation : quelles réservations demandées seront annulées ---------------------------------

/** Réservation active du membre, pour une séance d'une heure qui commence à cette heure (Bruxelles, en hiver). */
function reservation(id: number, debut: string): ReservationLue {
  const depart = new Date(`${debut}:00+01:00`);
  return {
    id,
    creneauId: 100 + id,
    titre: `Séance ${id}`,
    type: 'libre',
    debut: depart,
    fin: new Date(depart.getTime() + 3_600_000),
    site: 'Salle',
    espace: 'salle',
    origine: 'membre',
  };
}

const COMMENCEE = reservation(1, '2026-12-12T08:30');
const DEMAIN_TOT = reservation(2, '2026-12-13T08:00'); // dans moins de 24 h
const LOINTAINE = reservation(3, '2026-12-20T10:00');

describe('deciderAnnulation', () => {
  it('« toutes » : écarte les séances commencées, met à part celles à moins de 24 h, annule le reste', () => {
    expect(deciderAnnulation('toutes', [COMMENCEE, DEMAIN_TOT, LOINTAINE], MAINTENANT, false)).toEqual({
      ok: true,
      annulables: [LOINTAINE],
      bloquees: [{ reservation: DEMAIN_TOT, raison: 'delai_depasse' }],
    });
  });

  it('« toutes » sans séance à venir : refus « aucune réservation »', () => {
    expect(deciderAnnulation('toutes', [COMMENCEE], MAINTENANT, false)).toEqual({
      ok: false,
      raison: 'aucune_reservation',
      bloquees: [],
    });
  });

  it('un identifiant qui n’est pas une réservation active du membre : rien n’est annulé', () => {
    expect(deciderAnnulation([3, 999], [LOINTAINE], MAINTENANT, false)).toEqual({
      ok: false,
      raison: 'reservation_introuvable',
      bloquees: [],
    });
  });

  it('aucune réservation demandée ne peut plus l’être : refus, avec la raison de chacune', () => {
    expect(deciderAnnulation([1, 2], [COMMENCEE, DEMAIN_TOT], MAINTENANT, false)).toEqual({
      ok: false,
      raison: 'plus_annulable',
      bloquees: [
        { reservation: COMMENCEE, raison: 'seance_commencee' },
        { reservation: DEMAIN_TOT, raison: 'delai_depasse' },
      ],
    });
  });

  it('le responsable n’est pas tenu par les 24 h', () => {
    expect(deciderAnnulation([2], [DEMAIN_TOT], MAINTENANT, true)).toEqual({ ok: true, annulables: [DEMAIN_TOT], bloquees: [] });
  });
});
