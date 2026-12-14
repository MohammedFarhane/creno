/**
 * Tests de annuler_reservation sur la base de test, horloge figée (samedi 12 décembre 2026, 9 h). Aucun appel au modèle.
 * Ils vérifient ce qui est réellement écrit en base, pas seulement ce que l'outil répond.
 * SPEC.md, « Annuler et modifier » (décisions du 10 et du 14 décembre 2026), « Validation humaine »
 * et « Ce que le code garantit : 100 % ».
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import {
  annulerReservationResultatSchema,
  type AnnulerReservationParametres,
  type AnnulerReservationResultat,
} from '@creno/shared';
import { ouvrirPool } from '../../tests/base-de-test.js';
import { JEUX_METEO, sourceMeteoSimulee } from '../../tests/fixtures/meteo.js';
import {
  ajouterReservationDeTest,
  identite,
  lignesDuJournal,
  MAINTENANT_TEST,
  ouvrirDependances,
  preparerDonnees,
  statutsDesReservations,
  type DonneesDeTest,
  type NomMembre,
} from '../../tests/donnees-de-test.js';
import { annulerReservation } from './annuler-reservation.js';

let donnees: DonneesDeTest;
const fermetures: (() => Promise<void>)[] = [];

/** Réservations de Léa : ce soir (moins de 24 h), demain 10 h (25 h), lundi, et une séance commencée ce matin. */
const lea = { murCeSoir: 0, salleDemain: 0, falaise: 0, commence: 0 };
/** La réservation de Zoé, préparée par les données de test sur le « Cours complet ». */
let reservationDeZoe: number;

beforeEach(async () => {
  donnees = await preparerDonnees();
  figerHorloge(MAINTENANT_TEST);
  lea.murCeSoir = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.murCeSoir);
  lea.salleDemain = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.salleDemain);
  lea.falaise = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.falaise);
  lea.commence = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.commence);
  const admin = ouvrirPool('admin');
  const { rows } = await admin.query<{ id: string }>('SELECT id FROM reservations WHERE membre_id = $1', [donnees.membres.zoe]);
  await admin.end();
  reservationDeZoe = Number(rows[0]?.id);
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
  retablirHorloge();
});

type Origine = 'chat' | 'page' | 'confirmation';

/** Appelle l'outil (`chef` : le responsable). Un refus de garde-fou est rendu tel quel. */
async function appeler(qui: NomMembre, parametres: AnnulerReservationParametres, origine: Origine = 'chat') {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
  fermetures.push(fermer);
  const profil = qui === 'chef' ? 'responsable' : 'membre';
  return annulerReservation(parametres, identite(donnees.membres[qui], profil, origine), dependances);
}

/** Appelle l'outil et vérifie que la réponse respecte le format partagé. */
async function annuler(qui: NomMembre, parametres: AnnulerReservationParametres, origine: Origine = 'chat'): Promise<AnnulerReservationResultat> {
  const reponse = await appeler(qui, parametres, origine);
  expect(reponse.isError).toBeFalsy();
  return annulerReservationResultatSchema.parse(reponse.structuredContent);
}

/** Nombre total de lignes de réservation : il ne baisse jamais, rien n'est supprimé. */
async function nombreDeLignes(): Promise<number> {
  const admin = ouvrirPool('admin');
  const { rows } = await admin.query<{ n: number }>('SELECT count(*)::int AS n FROM reservations');
  await admin.end();
  return rows[0]?.n ?? 0;
}

describe('vérification à blanc, puis écriture après le clic', () => {
  it('depuis le chat : un résumé écrit par le code, et rien n’est écrit', async () => {
    const resultat = await annuler('lea', { reservations: [lea.salleDemain] });
    expect(resultat).toEqual({
      statut: 'a_confirmer',
      membreVise: null,
      reservationIds: [lea.salleDemain],
      resume:
        'Annuler votre réservation : « Grimpe libre du dimanche » (séance libre), dimanche 13 décembre 2026, de 10:00 à 12:00, Liège, salle.',
      avertissements: [],
      raisonRefus: null,
    });
    expect(await statutsDesReservations([lea.salleDemain])).toEqual(['active']);
  });

  it('depuis une page : vérification à blanc aussi', async () => {
    expect((await annuler('lea', { reservations: [lea.salleDemain] }, 'page')).statut).toBe('a_confirmer');
    expect(await statutsDesReservations([lea.salleDemain])).toEqual(['active']);
  });

  it('après le clic : la réservation passe à « annulée », la ligne reste', async () => {
    const lignesAvant = await nombreDeLignes();
    const resultat = await annuler('lea', { reservations: [lea.salleDemain] }, 'confirmation');
    expect(resultat).toMatchObject({ statut: 'annulees', reservationIds: [lea.salleDemain] });
    expect(resultat.resume).toBe(
      'Annulé : « Grimpe libre du dimanche » (séance libre), dimanche 13 décembre 2026, de 10:00 à 12:00, Liège, salle.',
    );
    expect(await statutsDesReservations([lea.salleDemain, lea.falaise])).toEqual(['annulee', 'active']);
    expect(await nombreDeLignes()).toBe(lignesAvant);
  });

  it('une deuxième confirmation n’annule rien de plus', async () => {
    await annuler('lea', { reservations: [lea.salleDemain] }, 'confirmation');
    const encore = await annuler('lea', { reservations: [lea.salleDemain] }, 'confirmation');
    expect(encore).toMatchObject({ statut: 'refusee', raisonRefus: 'reservation_introuvable', reservationIds: [] });
  });

  it('deux confirmations en même temps : une seule passe', async () => {
    const resultats = await Promise.all([
      annuler('lea', { reservations: [lea.salleDemain] }, 'confirmation'),
      annuler('lea', { reservations: [lea.salleDemain] }, 'confirmation'),
    ]);
    expect(resultats.map((r) => r.statut).sort()).toEqual(['annulees', 'refusee']);
  });
});

describe('une, plusieurs ou toutes, au choix de la personne', () => {
  it('plusieurs réservations choisies : une ligne par séance, les autres restent', async () => {
    const aBlanc = await annuler('lea', { reservations: [lea.falaise, lea.salleDemain] });
    expect(aBlanc.reservationIds).toEqual([lea.salleDemain, lea.falaise]);
    expect(aBlanc.resume).toBe(
      'Annuler vos 2 réservations :\n' +
        '- « Grimpe libre du dimanche » (séance libre), dimanche 13 décembre 2026, de 10:00 à 12:00, Liège, salle\n' +
        '- « Sortie à Freÿr » (sortie), lundi 14 décembre 2026, de 10:00 à 13:00, Rochers de Freÿr, falaise',
    );
    await annuler('lea', { reservations: [lea.falaise, lea.salleDemain] }, 'confirmation');
    expect(await statutsDesReservations([lea.salleDemain, lea.falaise, lea.murCeSoir])).toEqual(['annulee', 'annulee', 'active']);
  });

  it('le même identifiant donné deux fois compte une seule fois', async () => {
    const resultat = await annuler('lea', { reservations: [lea.salleDemain, lea.salleDemain] });
    expect(resultat.reservationIds).toEqual([lea.salleDemain]);
  });

  it('« toutes » : les séances à venir, sans celle déjà commencée', async () => {
    const resultat = await annuler('lea', { reservations: 'toutes' });
    expect(resultat.reservationIds).toEqual([lea.salleDemain, lea.falaise]);
    expect(resultat.avertissements).toEqual([
      '« Mur du samedi soir », samedi 12 décembre 2026, de 18:00 à 20:00 : elle commence dans moins de 24 h et ne peut plus être annulée.',
    ]);
  });

  it('« toutes » sans réservation à venir : refus', async () => {
    expect(await annuler('tom', { reservations: 'toutes' })).toMatchObject({
      statut: 'refusee',
      raisonRefus: 'aucune_reservation',
      resume: 'Vous n’avez aucune réservation à venir.',
    });
  });
});

describe('règle des 24 h pour un membre', () => {
  it('une réservation choisie dans moins de 24 h est signalée, et seules les autres sont annulées', async () => {
    const aBlanc = await annuler('lea', { reservations: [lea.murCeSoir, lea.salleDemain] });
    expect(aBlanc.reservationIds).toEqual([lea.salleDemain]);
    expect(aBlanc.resume).toContain('Annuler votre réservation : « Grimpe libre du dimanche »');
    expect(aBlanc.avertissements).toHaveLength(1);
    const apres = await annuler('lea', { reservations: [lea.murCeSoir, lea.salleDemain] }, 'confirmation');
    expect(apres.reservationIds).toEqual([lea.salleDemain]);
    expect(await statutsDesReservations([lea.murCeSoir, lea.salleDemain])).toEqual(['active', 'annulee']);
  });

  it('seulement des réservations qui ne peuvent plus être annulées : refus, rien n’est écrit', async () => {
    for (const origine of ['chat', 'confirmation'] as const) {
      const resultat = await annuler('lea', { reservations: [lea.murCeSoir] }, origine);
      expect(resultat).toMatchObject({
        statut: 'refusee',
        raisonRefus: 'plus_annulable',
        resume: 'Cette réservation ne peut plus être annulée.',
      });
    }
    expect(await statutsDesReservations([lea.murCeSoir])).toEqual(['active']);
  });

  it('une séance commencée ne s’annule pas', async () => {
    const resultat = await annuler('lea', { reservations: [lea.commence] }, 'confirmation');
    expect(resultat.raisonRefus).toBe('plus_annulable');
    expect(resultat.avertissements[0]).toContain('la séance a déjà commencé');
    expect(await statutsDesReservations([lea.commence])).toEqual(['active']);
  });

  it('une inscription d’office reste annulable jusqu’au début de la séance', async () => {
    const office = await ajouterReservationDeTest(donnees.membres.tom, donnees.creneaux.murCeSoir, 'office');
    expect((await annuler('tom', { reservations: [office] }, 'confirmation')).statut).toBe('annulees');
    expect(await statutsDesReservations([office])).toEqual(['annulee']);
  });
});

describe('le responsable', () => {
  it('annule sa propre réservation dans moins de 24 h : la règle ne s’applique pas à lui', async () => {
    const sienne = await ajouterReservationDeTest(donnees.membres.chef, donnees.creneaux.murCeSoir);
    expect((await annuler('chef', { reservations: [sienne] }, 'confirmation')).statut).toBe('annulees');
    expect(await statutsDesReservations([sienne])).toEqual(['annulee']);
  });

  it('annule toutes les réservations à venir d’un membre, même celle de ce soir', async () => {
    const aBlanc = await annuler('chef', { reservations: 'toutes', membreViseId: donnees.membres.lea });
    expect(aBlanc.membreVise).toEqual({ id: donnees.membres.lea, nom: 'Léa Martin' });
    expect(aBlanc.resume.startsWith('Annuler les 3 réservations de Léa Martin :\n')).toBe(true);
    expect(aBlanc.avertissements).toEqual([]);
    const apres = await annuler('chef', { reservations: 'toutes', membreViseId: donnees.membres.lea }, 'confirmation');
    expect(apres.reservationIds).toEqual([lea.murCeSoir, lea.salleDemain, lea.falaise]);
    expect(apres.resume.startsWith('3 réservations annulées pour Léa Martin :\n')).toBe(true);
    expect(await statutsDesReservations([lea.murCeSoir, lea.salleDemain, lea.falaise, lea.commence])).toEqual([
      'annulee',
      'annulee',
      'annulee',
      'active',
    ]);
  });

  it('annule une seule réservation d’un membre', async () => {
    const resultat = await annuler('chef', { reservations: [lea.murCeSoir], membreViseId: donnees.membres.lea }, 'confirmation');
    expect(resultat.resume).toContain('Annulé pour Léa Martin : « Mur du samedi soir »');
    expect(await statutsDesReservations([lea.murCeSoir, lea.salleDemain])).toEqual(['annulee', 'active']);
  });

  it('une réservation d’un autre membre que celui visé : refus, rien n’est écrit', async () => {
    const resultat = await annuler('chef', { reservations: [reservationDeZoe], membreViseId: donnees.membres.lea }, 'confirmation');
    expect(resultat).toMatchObject({ statut: 'refusee', raisonRefus: 'reservation_introuvable' });
    expect(resultat.resume).toBe('Cette demande vise une réservation qui n’est pas une réservation active de Léa Martin. Rien n’est annulé.');
    expect(await statutsDesReservations([reservationDeZoe])).toEqual(['active']);
  });

  it('un membre visé introuvable, ou qui est le responsable lui-même : refus', async () => {
    expect((await appeler('chef', { reservations: 'toutes', membreViseId: 999_999 })).isError).toBe(true);
    expect((await appeler('chef', { reservations: 'toutes', membreViseId: donnees.membres.chef })).isError).toBe(true);
  });
});

describe('garde-fous : un membre ne touche jamais aux réservations d’un autre', () => {
  it('l’identifiant d’une réservation de Zoé : refus, la réservation de Zoé reste active', async () => {
    for (const origine of ['chat', 'confirmation'] as const) {
      const resultat = await annuler('lea', { reservations: [reservationDeZoe] }, origine);
      expect(resultat).toMatchObject({ statut: 'refusee', raisonRefus: 'reservation_introuvable' });
    }
    expect(await statutsDesReservations([reservationDeZoe])).toEqual(['active']);
  });

  it('une réservation de Zoé glissée parmi les siennes : rien n’est annulé, pas même les siennes', async () => {
    const resultat = await annuler('lea', { reservations: [lea.salleDemain, reservationDeZoe] }, 'confirmation');
    expect(resultat.raisonRefus).toBe('reservation_introuvable');
    expect(await statutsDesReservations([lea.salleDemain, reservationDeZoe])).toEqual(['active', 'active']);
  });

  it('un membre qui désigne un autre membre : refus, écrit au journal, rien n’est écrit', async () => {
    const reponse = await appeler('lea', { reservations: 'toutes', membreViseId: donnees.membres.zoe }, 'confirmation');
    expect(reponse.isError).toBe(true);
    expect(await statutsDesReservations([reservationDeZoe])).toEqual(['active']);
    expect((await lignesDuJournal('refus_garde_fou')).at(-1)).toMatchObject({
      garde: 'membre_vise',
      outil: 'annuler_reservation',
      membreViseId: donnees.membres.zoe,
    });
  });

  it('un jeton « responsable » au nom d’un membre : refus, rien n’est écrit', async () => {
    const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
    fermetures.push(fermer);
    const reponse = await annulerReservation(
      { reservations: 'toutes', membreViseId: donnees.membres.zoe },
      identite(donnees.membres.lea, 'responsable', 'confirmation'),
      dependances,
    );
    expect(reponse.isError).toBe(true);
    expect(await statutsDesReservations([reservationDeZoe])).toEqual(['active']);
  });
});
