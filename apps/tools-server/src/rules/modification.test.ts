/**
 * Tests de la règle de modification d'une réservation (SPEC.md, « Règles métier », Annuler et modifier),
 * sans base de données : la situation lue par l'outil est écrite à la main.
 */
import { describe, expect, it } from 'vitest';
import type { CreneauLu, MembreLu, ReservationLue } from '../db/requetes.js';
import { deciderModification } from './modification.js';

const MAINTENANT = new Date('2026-12-12T09:00:00+01:00');
const LEA: MembreLu = { id: 1, nom: 'Léa', profil: 'membre', niveau: 'intermediaire' };
const RESPONSABLE: MembreLu = { id: 9, nom: 'Claire', profil: 'responsable', niveau: null };

/** Une date de Bruxelles, en hiver. */
const a = (heure: string) => new Date(`${heure}:00+01:00`);

/** La réservation à remplacer : séance du créneau 10, à cette heure, pendant une heure. */
function ancienne(debut: string): ReservationLue {
  return {
    id: 5,
    creneauId: 10,
    titre: 'Grimpe libre',
    type: 'libre',
    debut: a(debut),
    fin: new Date(a(debut).getTime() + 3_600_000),
    site: 'Salle',
    espace: 'salle',
    origine: 'membre',
  };
}

/** Un créneau ouvert d'une heure, avec des places libres, sauf ce que le test change. */
function creneau(id: number, debut: string, change: Partial<CreneauLu> = {}): CreneauLu {
  return {
    id,
    debut: a(debut),
    fin: new Date(a(debut).getTime() + 3_600_000),
    type: 'libre',
    titre: `Séance ${id}`,
    niveauRequis: 'debutant',
    nombrePlaces: 8,
    statut: 'ouvert',
    lieuId: 1,
    site: 'Salle',
    espace: 'salle',
    latitude: 50.6,
    longitude: 5.5,
    reservationsActives: 0,
    ...change,
  };
}

const LOINTAINE = ancienne('2026-12-20T10:00');
/** Les séances que Léa a réservées : seulement celle à remplacer. */
const RESERVEES = [{ creneauId: 10, titre: 'Grimpe libre', debut: LOINTAINE.debut, fin: LOINTAINE.fin }];

describe('deciderModification', () => {
  it('la réservation n’est pas une réservation active de la personne : refus', () => {
    const decision = deciderModification({ ancienne: undefined, creneau: creneau(11, '2026-12-21T10:00'), reservees: [] }, LEA, MAINTENANT);
    expect(decision).toMatchObject({ ok: false, refus: { raison: 'reservation_introuvable' } });
  });

  it('un membre ne remplace plus une séance qui commence dans moins de 24 h', () => {
    const proche = ancienne('2026-12-13T08:00');
    const decision = deciderModification({ ancienne: proche, creneau: creneau(11, '2026-12-21T10:00'), reservees: [] }, LEA, MAINTENANT);
    expect(decision).toEqual({
      ok: false,
      refus: { raison: 'plus_modifiable', explication: 'Cette réservation commence dans moins de 24 h : elle ne peut plus être modifiée.' },
    });
  });

  it('le responsable remplace encore une séance à moins de 24 h', () => {
    const proche = ancienne('2026-12-13T08:00');
    const nouveau = creneau(11, '2026-12-21T10:00');
    expect(deciderModification({ ancienne: proche, creneau: nouveau, reservees: [] }, RESPONSABLE, MAINTENANT)).toEqual({
      ok: true,
      ancienne: proche,
      creneau: nouveau,
    });
  });

  it('le nouveau créneau n’existe pas : refus', () => {
    const decision = deciderModification({ ancienne: LOINTAINE, creneau: undefined, reservees: RESERVEES }, LEA, MAINTENANT);
    expect(decision).toMatchObject({ ok: false, refus: { raison: 'creneau_introuvable' } });
  });

  it('le nouveau créneau est celui déjà réservé : refus « même séance »', () => {
    const decision = deciderModification({ ancienne: LOINTAINE, creneau: creneau(10, '2026-12-20T10:00'), reservees: RESERVEES }, LEA, MAINTENANT);
    expect(decision).toMatchObject({ ok: false, refus: { raison: 'meme_seance' } });
  });

  it('l’ancienne séance ne compte pas comme un chevauchement : elle va être annulée', () => {
    const memeHeure = creneau(11, '2026-12-20T10:00');
    expect(deciderModification({ ancienne: LOINTAINE, creneau: memeHeure, reservees: RESERVEES }, LEA, MAINTENANT)).toEqual({
      ok: true,
      ancienne: LOINTAINE,
      creneau: memeHeure,
    });
  });

  it('la nouvelle séance suit les règles de réserver : niveau insuffisant refusé', () => {
    const pro = creneau(11, '2026-12-21T10:00', { niveauRequis: 'professionnel' });
    const decision = deciderModification({ ancienne: LOINTAINE, creneau: pro, reservees: RESERVEES }, LEA, MAINTENANT);
    expect(decision).toMatchObject({ ok: false, refus: { raison: 'niveau_insuffisant' } });
  });
});
