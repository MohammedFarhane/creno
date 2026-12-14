/** Tests de la règle d'annulation (SPEC.md, « Règles métier », Annuler et modifier). */
import { describe, expect, it } from 'vitest';
import { raisonNonAnnulable } from './annulation.js';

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
