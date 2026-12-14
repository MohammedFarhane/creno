/** Tests des règles d'un créneau ajouté, modifié ou annulé (SPEC.md, « Le responsable et ses créneaux »). */
import { describe, expect, it } from 'vitest';
import { avertissementsInscrits, verifierCreneauModifiable, verifierCreneauPrevu, type CreneauPrevu } from './creneau.js';

const MAINTENANT = new Date('2026-12-12T09:00:00+01:00');

/** Instant de Bruxelles, en hiver. */
function a(instant: string): Date {
  return new Date(`${instant}:00+01:00`);
}

/** Un cours en salle, demain de 18 h à 20 h, avec 8 places : permis. */
const PERMIS: CreneauPrevu = { type: 'cours', espace: 'salle', debut: a('2026-12-13T18:00'), fin: a('2026-12-13T20:00'), nombrePlaces: 8 };

describe('créneau prévu', () => {
  it('permet un cours en salle à venir', () => {
    expect(verifierCreneauPrevu(PERMIS, MAINTENANT, 0)).toBeNull();
  });

  it('permet une sortie en falaise, refuse une sortie en salle ou sur un mur extérieur', () => {
    expect(verifierCreneauPrevu({ ...PERMIS, type: 'sortie', espace: 'falaise' }, MAINTENANT, 0)).toBeNull();
    expect(verifierCreneauPrevu({ ...PERMIS, type: 'sortie', espace: 'salle' }, MAINTENANT, 0)?.raison).toBe('sortie_hors_falaise');
    expect(verifierCreneauPrevu({ ...PERMIS, type: 'sortie', espace: 'mur_exterieur' }, MAINTENANT, 0)?.raison).toBe('sortie_hors_falaise');
  });

  it('refuse une fin avant le début, ou égale au début', () => {
    expect(verifierCreneauPrevu({ ...PERMIS, fin: a('2026-12-13T17:00') }, MAINTENANT, 0)?.raison).toBe('horaires_invalides');
    expect(verifierCreneauPrevu({ ...PERMIS, fin: PERMIS.debut }, MAINTENANT, 0)?.raison).toBe('horaires_invalides');
  });

  it('refuse une séance qui commence maintenant ou avant ; permet une minute après', () => {
    expect(verifierCreneauPrevu({ ...PERMIS, debut: MAINTENANT }, MAINTENANT, 0)?.raison).toBe('debut_passe');
    expect(verifierCreneauPrevu({ ...PERMIS, debut: a('2026-12-11T18:00') }, MAINTENANT, 0)?.raison).toBe('debut_passe');
    expect(verifierCreneauPrevu({ ...PERMIS, debut: a('2026-12-12T09:01') }, MAINTENANT, 0)).toBeNull();
  });

  it('refuse moins de places que de réservations actives ; permet autant', () => {
    const refus = verifierCreneauPrevu({ ...PERMIS, nombrePlaces: 2 }, MAINTENANT, 3);
    expect(refus?.raison).toBe('places_insuffisantes');
    expect(refus?.explication).toContain('3');
    expect(verifierCreneauPrevu({ ...PERMIS, nombrePlaces: 3 }, MAINTENANT, 3)).toBeNull();
  });
});

describe('créneau existant', () => {
  it('se modifie s’il est ouvert et à venir', () => {
    expect(verifierCreneauModifiable({ statut: 'ouvert', debut: a('2026-12-13T18:00') }, MAINTENANT)).toBeNull();
  });

  it('ne se modifie plus s’il est annulé, pour la météo ou non', () => {
    expect(verifierCreneauModifiable({ statut: 'annule', debut: a('2026-12-13T18:00') }, MAINTENANT)?.raison).toBe('creneau_annule');
    expect(verifierCreneauModifiable({ statut: 'annule_meteo', debut: a('2026-12-13T18:00') }, MAINTENANT)?.raison).toBe('creneau_annule');
  });

  it('ne se modifie plus s’il a commencé', () => {
    expect(verifierCreneauModifiable({ statut: 'ouvert', debut: MAINTENANT }, MAINTENANT)?.raison).toBe('seance_commencee');
  });
});

describe('inscrits non conformes après une modification', () => {
  const autre = { titre: 'Bloc libre', debut: a('2026-12-14T18:00'), fin: a('2026-12-14T20:00') };
  const lea = { nom: 'Léa Martin', niveau: 'intermediaire', autresSeances: [autre] } as const;
  const claire = { nom: 'Claire Dumont', niveau: null, autresSeances: [] } as const;

  it('avertit pour un niveau trop bas, jamais pour le responsable sans niveau', () => {
    const avertissements = avertissementsInscrits([lea, claire], 'professionnel', null);
    expect(avertissements).toHaveLength(1);
    expect(avertissements[0]).toContain('Léa Martin');
    expect(avertissements[0]).toContain('sa réservation est gardée');
  });

  it('avertit pour un nouvel horaire en même temps qu’une autre séance de l’inscrit', () => {
    const avertissements = avertissementsInscrits([lea], null, { debut: a('2026-12-14T19:00'), fin: a('2026-12-14T21:00') });
    expect(avertissements).toHaveLength(1);
    expect(avertissements[0]).toContain('« Bloc libre »');
  });

  it('n’avertit pas quand rien ne gêne, ni quand niveau et horaires ne changent pas', () => {
    expect(avertissementsInscrits([lea], 'debutant', { debut: a('2026-12-14T20:00'), fin: a('2026-12-14T22:00') })).toEqual([]);
    expect(avertissementsInscrits([lea], null, null)).toEqual([]);
  });
});
