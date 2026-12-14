/**
 * Tests de modifier_reservation sur la base de test, horloge figée (samedi 12 décembre 2026, 9 h). Aucun appel au modèle.
 * Ils vérifient ce qui est réellement écrit en base : la nouvelle réservation et l'annulation de l'ancienne vont ensemble.
 * SPEC.md, « Annuler et modifier », « Validation humaine » et « Ce que le code garantit : 100 % ».
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import { modifierReservationResultatSchema, type ModifierReservationResultat } from '@creno/shared';
import { ouvrirPool } from '../../tests/base-de-test.js';
import { JEUX_METEO, sourceMeteoSimulee, type ValeursMeteo } from '../../tests/fixtures/meteo.js';
import {
  ajouterReservationDeTest,
  identite,
  lignesDuJournal,
  MAINTENANT_TEST,
  ouvrirDependances,
  preparerDonnees,
  reservationsActives,
  statutsDesReservations,
  type DonneesDeTest,
  type NomCreneau,
  type NomMembre,
} from '../../tests/donnees-de-test.js';
import { modifierReservation } from './modifier-reservation.js';
import { reserver } from './reserver.js';

let donnees: DonneesDeTest;
const fermetures: (() => Promise<void>)[] = [];

/** Réservations de Léa (intermédiaire) : demain 10 h (dans 25 h) et ce soir 18 h (dans moins de 24 h). */
let salleDemain: number;
let murCeSoir: number;

beforeEach(async () => {
  donnees = await preparerDonnees();
  figerHorloge(MAINTENANT_TEST);
  salleDemain = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.salleDemain);
  murCeSoir = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.murCeSoir);
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
  retablirHorloge();
});

type Origine = 'chat' | 'page' | 'confirmation';

/** Appelle l'outil (`chef` : le responsable) et vérifie que la réponse respecte le format partagé. */
async function modifier(
  qui: NomMembre,
  reservationId: number,
  creneau: NomCreneau | number,
  origine: Origine = 'chat',
  meteo: ValeursMeteo = JEUX_METEO.beauTemps,
): Promise<ModifierReservationResultat> {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(meteo));
  fermetures.push(fermer);
  const creneauId = typeof creneau === 'number' ? creneau : donnees.creneaux[creneau];
  const profil = qui === 'chef' ? 'responsable' : 'membre';
  const reponse = await modifierReservation({ reservationId, creneauId }, identite(donnees.membres[qui], profil, origine), dependances);
  expect(reponse.isError).toBeFalsy();
  return modifierReservationResultatSchema.parse(reponse.structuredContent);
}

/** Créneaux réservés et actifs d'une personne, lus avec le compte administrateur. */
async function creneauxActifsDe(qui: NomMembre): Promise<number[]> {
  return (await reservationsActives()).filter((r) => r.membre_id === String(donnees.membres[qui])).map((r) => Number(r.creneau_id));
}

describe('vérification à blanc, puis écriture après le clic', () => {
  it('depuis le chat : un résumé écrit par le code, et rien n’est écrit', async () => {
    const resultat = await modifier('lea', salleDemain, 'dernierePlace');
    expect(resultat).toEqual({
      statut: 'a_confirmer',
      reservationId: salleDemain,
      creneauId: donnees.creneaux.dernierePlace,
      resume:
        'Remplacer votre réservation « Grimpe libre du dimanche » (séance libre), dimanche 13 décembre 2026, de 10:00 à 12:00, Liège, salle\n' +
        'par « Dernière place » (cours), vendredi 18 décembre 2026, de 18:00 à 20:00, Namur, salle.',
      avertissements: [],
      raisonRefus: null,
      nouvelleReservationId: null,
    });
    expect(await creneauxActifsDe('lea')).toEqual([donnees.creneaux.salleDemain, donnees.creneaux.murCeSoir]);
  });

  it('depuis une page : vérification à blanc aussi', async () => {
    expect((await modifier('lea', salleDemain, 'dernierePlace', 'page')).statut).toBe('a_confirmer');
    expect(await statutsDesReservations([salleDemain])).toEqual(['active']);
  });

  it('après le clic : la nouvelle réservation est écrite et l’ancienne annulée, ensemble', async () => {
    const resultat = await modifier('lea', salleDemain, 'dernierePlace', 'confirmation');
    expect(resultat.statut).toBe('modifiee');
    expect(resultat.resume).toBe(
      'Réservation modifiée : « Dernière place » (cours), vendredi 18 décembre 2026, de 18:00 à 20:00, Namur, salle.\n' +
        'Ancienne réservation annulée : « Grimpe libre du dimanche » (séance libre), dimanche 13 décembre 2026, de 10:00 à 12:00, Liège, salle.',
    );
    expect(await statutsDesReservations([salleDemain, resultat.nouvelleReservationId ?? 0])).toEqual(['annulee', 'active']);
    const nouvelle = (await reservationsActives()).find((r) => r.creneau_id === String(donnees.creneaux.dernierePlace));
    expect(nouvelle).toMatchObject({ membre_id: String(donnees.membres.lea), origine: 'membre' });
    expect(nouvelle?.reservee_a.toISOString()).toBe('2026-12-12T08:00:00.000Z');
  });

  it('une deuxième confirmation ne modifie rien de plus', async () => {
    await modifier('lea', salleDemain, 'dernierePlace', 'confirmation');
    expect(await modifier('lea', salleDemain, 'touche', 'confirmation')).toMatchObject({
      statut: 'refusee',
      raisonRefus: 'reservation_introuvable',
    });
    expect(await creneauxActifsDe('lea')).toEqual([donnees.creneaux.murCeSoir, donnees.creneaux.dernierePlace]);
  });
});

describe('la réservation à remplacer', () => {
  it('un membre ne modifie plus une réservation dans moins de 24 h', async () => {
    for (const origine of ['chat', 'confirmation'] as const) {
      expect(await modifier('lea', murCeSoir, 'touche', origine)).toMatchObject({
        statut: 'refusee',
        raisonRefus: 'plus_modifiable',
        resume: 'Cette réservation commence dans moins de 24 h : elle ne peut plus être modifiée.',
      });
    }
    expect(await creneauxActifsDe('lea')).toEqual([donnees.creneaux.salleDemain, donnees.creneaux.murCeSoir]);
  });

  it('une séance commencée ne se modifie pas', async () => {
    const commencee = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.commence);
    expect(await modifier('lea', commencee, 'touche', 'confirmation')).toMatchObject({
      raisonRefus: 'plus_modifiable',
      resume: 'La séance de cette réservation a déjà commencé : elle ne peut plus être modifiée.',
    });
  });

  it('une inscription d’office se modifie jusqu’au début, comme elle s’annule', async () => {
    const office = await ajouterReservationDeTest(donnees.membres.tom, donnees.creneaux.murCeSoir, 'office');
    expect((await modifier('tom', office, 'salleDemain', 'confirmation')).statut).toBe('modifiee');
  });

  it('la réservation d’un autre membre : refus, rien n’est écrit', async () => {
    const admin = ouvrirPool('admin');
    const { rows } = await admin.query<{ id: string }>('SELECT id FROM reservations WHERE membre_id = $1', [donnees.membres.zoe]);
    await admin.end();
    const deZoe = Number(rows[0]?.id);
    for (const origine of ['chat', 'confirmation'] as const) {
      expect(await modifier('lea', deZoe, 'touche', origine)).toMatchObject({ statut: 'refusee', raisonRefus: 'reservation_introuvable' });
    }
    expect(await statutsDesReservations([deZoe])).toEqual(['active']);
    expect(await creneauxActifsDe('lea')).toEqual([donnees.creneaux.salleDemain, donnees.creneaux.murCeSoir]);
  });
});

describe('la nouvelle séance suit les règles de reserver ; après un refus, l’ancienne reste', () => {
  it('séance complète, niveau trop élevé, annulée, commencée ou inexistante : refusé', async () => {
    const cas: [NomCreneau | number, string][] = [
      ['complet', 'complet'],
      ['pro', 'niveau_insuffisant'],
      ['annule', 'creneau_annule'],
      ['commence', 'seance_commencee'],
      [999_999, 'creneau_introuvable'],
    ];
    for (const [creneau, raison] of cas) {
      expect((await modifier('lea', salleDemain, creneau, 'confirmation')).raisonRefus).toBe(raison);
    }
    expect(await creneauxActifsDe('lea')).toEqual([donnees.creneaux.salleDemain, donnees.creneaux.murCeSoir]);
  });

  it('la même séance que l’ancienne : refusé', async () => {
    expect(await modifier('lea', salleDemain, 'salleDemain')).toMatchObject({
      raisonRefus: 'meme_seance',
      resume: 'C’est déjà la séance de cette réservation.',
    });
  });

  it('une séance déjà réservée par ailleurs : refusé', async () => {
    const falaise = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.falaise);
    expect((await modifier('lea', falaise, 'salleDemain')).raisonRefus).toBe('deja_reserve');
  });

  it('une séance qui chevauche seulement l’ancienne : permis', async () => {
    expect((await modifier('lea', salleDemain, 'chevauche')).statut).toBe('a_confirmer');
    expect((await modifier('lea', salleDemain, 'chevauche', 'confirmation')).statut).toBe('modifiee');
    expect(await creneauxActifsDe('lea')).toEqual([donnees.creneaux.murCeSoir, donnees.creneaux.chevauche]);
  });

  it('une séance qui chevauche une autre réservation : refusé, en la nommant', async () => {
    const falaise = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.falaise);
    const resultat = await modifier('lea', falaise, 'chevauche', 'confirmation');
    expect(resultat.raisonRefus).toBe('chevauchement');
    expect(resultat.resume).toContain('« Grimpe libre du dimanche »');
    expect(await statutsDesReservations([falaise])).toEqual(['active']);
  });
});

describe('avertissements avant la confirmation', () => {
  it('nouvelle séance dans moins de 24 h : un membre est prévenu qu’il ne pourra plus l’annuler', async () => {
    const deTom = await ajouterReservationDeTest(donnees.membres.tom, donnees.creneaux.salleDemain);
    expect((await modifier('tom', deTom, 'murCeSoir')).avertissements).toEqual([
      'Cette séance commence dans moins de 24 h : une fois confirmée, la réservation ne pourra plus être annulée.',
    ]);
  });

  it('météo à risque pour la nouvelle séance : signalée', async () => {
    const resultat = await modifier('lea', salleDemain, 'falaise', 'chat', JEUX_METEO.pluie);
    expect(resultat.statut).toBe('a_confirmer');
    expect(resultat.avertissements).toEqual([
      'Météo à risque (pluie pendant la séance) : la séance pourrait être remplacée par une séance en salle.',
    ]);
  });
});

describe('le responsable, pour lui-même', () => {
  it('modifie une réservation dans moins de 24 h, vers un cours de tout niveau, sans avertissement des 24 h', async () => {
    const sienne = await ajouterReservationDeTest(donnees.membres.chef, donnees.creneaux.murCeSoir);
    expect((await modifier('chef', sienne, 'pro')).avertissements).toEqual([]);
    expect((await modifier('chef', sienne, 'pro', 'confirmation')).statut).toBe('modifiee');
    expect(await creneauxActifsDe('chef')).toEqual([donnees.creneaux.pro]);
  });

  it('ne modifie pas la réservation d’un membre', async () => {
    expect((await modifier('chef', salleDemain, 'touche', 'confirmation')).raisonRefus).toBe('reservation_introuvable');
    expect(await statutsDesReservations([salleDemain])).toEqual(['active']);
  });
});

describe('clics simultanés', () => {
  it('la même réservation modifiée deux fois en même temps vers deux séances : une seule modification', async () => {
    const resultats = await Promise.all([
      modifier('lea', salleDemain, 'dernierePlace', 'confirmation'),
      modifier('lea', salleDemain, 'touche', 'confirmation'),
    ]);
    expect(resultats.map((r) => r.statut).sort()).toEqual(['modifiee', 'refusee']);
    expect(await creneauxActifsDe('lea')).toHaveLength(2); // ce soir, plus une seule des deux nouvelles
    expect(await statutsDesReservations([salleDemain])).toEqual(['annulee']);
  });

  it('une modification et une réservation sur la dernière place, en même temps : une seule l’obtient', async () => {
    const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
    fermetures.push(fermer);
    const [modification, reservation] = await Promise.all([
      modifier('lea', salleDemain, 'dernierePlace', 'confirmation'),
      reserver({ creneauId: donnees.creneaux.dernierePlace }, identite(donnees.membres.tom, 'membre', 'confirmation'), dependances),
    ]);
    const surLaDernierePlace = (await reservationsActives()).filter((r) => r.creneau_id === String(donnees.creneaux.dernierePlace));
    expect(surLaDernierePlace).toHaveLength(1);
    if (modification.statut === 'refusee') {
      expect(modification.raisonRefus).toBe('complet');
      expect(await statutsDesReservations([salleDemain])).toEqual(['active']);
    } else {
      expect(reservation.structuredContent).toMatchObject({ statut: 'refusee', raisonRefus: 'complet' });
    }
  });
});

describe('garde-fous', () => {
  it('un jeton « responsable » au nom d’un membre : refus, rien n’est écrit', async () => {
    const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
    fermetures.push(fermer);
    const reponse = await modifierReservation(
      { reservationId: salleDemain, creneauId: donnees.creneaux.pro },
      identite(donnees.membres.lea, 'responsable', 'confirmation'),
      dependances,
    );
    expect(reponse.isError).toBe(true);
    expect(await statutsDesReservations([salleDemain])).toEqual(['active']);
    expect((await lignesDuJournal('refus_garde_fou')).at(-1)).toMatchObject({ garde: 'membre_inconnu', outil: 'modifier_reservation' });
  });
});
