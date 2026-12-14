/**
 * Tests de mes_reservations sur la base de test, horloge figée (samedi 12 décembre 2026, 9 h). Aucun appel au modèle.
 * SPEC.md, « Outils et périmètre de chaque outil » et « Annuler et modifier » (décisions du 10 et du 14 décembre 2026).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import { mesReservationsResultatSchema, type MesReservationsResultat } from '@creno/shared';
import { ouvrirPool } from '../../tests/base-de-test.js';
import { JEUX_METEO, sourceMeteoSimulee } from '../../tests/fixtures/meteo.js';
import {
  ajouterReservationDeTest,
  identite,
  lignesDuJournal,
  MAINTENANT_TEST,
  ouvrirDependances,
  preparerDonnees,
  type DonneesDeTest,
  type NomMembre,
} from '../../tests/donnees-de-test.js';
import { mesReservations } from './mes-reservations.js';

let donnees: DonneesDeTest;
const fermetures: (() => Promise<void>)[] = [];

/** Réservations de Léa : une en cours (8 h-10 h), trois à venir (dont une ce soir), une annulée. */
const reservationsDeLea: Record<'murCeSoir' | 'salleDemain' | 'falaise' | 'commence' | 'annulee', number> = {
  murCeSoir: 0,
  salleDemain: 0,
  falaise: 0,
  commence: 0,
  annulee: 0,
};

beforeEach(async () => {
  donnees = await preparerDonnees();
  figerHorloge(MAINTENANT_TEST);
  const lea = donnees.membres.lea;
  reservationsDeLea.murCeSoir = await ajouterReservationDeTest(lea, donnees.creneaux.murCeSoir);
  reservationsDeLea.salleDemain = await ajouterReservationDeTest(lea, donnees.creneaux.salleDemain);
  reservationsDeLea.falaise = await ajouterReservationDeTest(lea, donnees.creneaux.falaise);
  reservationsDeLea.commence = await ajouterReservationDeTest(lea, donnees.creneaux.commence);
  reservationsDeLea.annulee = await ajouterReservationDeTest(lea, donnees.creneaux.pro);
  const admin = ouvrirPool('admin');
  await admin.query("UPDATE reservations SET statut = 'annulee' WHERE id = $1", [reservationsDeLea.annulee]);
  await admin.end();
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
  retablirHorloge();
});

/** Appelle l'outil (`chef` : le responsable). Un refus est rendu tel quel, sinon la réponse est vérifiée. */
async function appeler(qui: NomMembre, membreViseId?: number) {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
  fermetures.push(fermer);
  const profil = qui === 'chef' ? 'responsable' : 'membre';
  const parametres = membreViseId === undefined ? {} : { membreViseId };
  return mesReservations(parametres, identite(donnees.membres[qui], profil), dependances);
}

async function lister(qui: NomMembre, membreViseId?: number): Promise<MesReservationsResultat> {
  const reponse = await appeler(qui, membreViseId);
  expect(reponse.isError).toBeFalsy();
  return mesReservationsResultatSchema.parse(reponse.structuredContent);
}

/** La réservation demandée dans un résultat. */
function trouver(resultat: MesReservationsResultat, id: number) {
  return resultat.reservations.find((reservation) => reservation.id === id);
}

describe('un membre voit ses réservations pas encore terminées', () => {
  it('dans l’ordre chronologique, séance en cours comprise, sans la réservation annulée', async () => {
    const resultat = await lister('lea');
    expect(resultat.membreVise).toBeNull();
    expect(resultat.reservations.map((r) => r.id)).toEqual([
      reservationsDeLea.commence,
      reservationsDeLea.murCeSoir,
      reservationsDeLea.salleDemain,
      reservationsDeLea.falaise,
    ]);
  });

  it('la séance en cours reste jusqu’à sa fin, et ne s’annule plus ; à 10 h pile, elle disparaît', async () => {
    expect(trouver(await lister('lea'), reservationsDeLea.commence)).toMatchObject({
      annulable: false,
      remarque: 'Attention : la séance a déjà commencé, elle ne peut plus être annulée.',
    });
    figerHorloge('2026-12-12T09:59:00+01:00');
    expect(trouver(await lister('lea'), reservationsDeLea.commence)).toBeDefined();
    figerHorloge('2026-12-12T10:00:00+01:00');
    expect(trouver(await lister('lea'), reservationsDeLea.commence)).toBeUndefined();
  });

  it('chaque réservation est décrite par le code, heures de Bruxelles', async () => {
    const resultat = await lister('lea');
    expect(trouver(resultat, reservationsDeLea.salleDemain)).toEqual({
      id: reservationsDeLea.salleDemain,
      creneauId: donnees.creneaux.salleDemain,
      titre: 'Grimpe libre du dimanche',
      type: 'libre',
      debut: '2026-12-13T10:00:00+01:00',
      fin: '2026-12-13T12:00:00+01:00',
      site: 'Liège',
      espace: 'salle',
      origine: 'membre',
      annulable: true,
      remarque: null,
    });
  });

  it('la séance de ce soir est signalée : elle ne peut plus être annulée', async () => {
    const ceSoir = trouver(await lister('lea'), reservationsDeLea.murCeSoir);
    expect(ceSoir).toMatchObject({
      annulable: false,
      remarque: 'Attention : elle commence dans moins de 24 h et ne peut plus être annulée.',
    });
  });

  it('une inscription d’office dans moins de 24 h reste annulable', async () => {
    await ajouterReservationDeTest(donnees.membres.tom, donnees.creneaux.murCeSoir, 'office');
    expect((await lister('tom')).reservations[0]).toMatchObject({ origine: 'office', annulable: true, remarque: null });
  });

  it('il ne voit pas les réservations des autres', async () => {
    const resultat = await lister('zoe');
    expect(resultat.reservations.map((r) => r.creneauId)).toEqual([donnees.creneaux.complet]);
  });

  it('sans réservation : une liste vide', async () => {
    expect((await lister('tom')).reservations).toEqual([]);
  });
});

describe('le responsable', () => {
  it('voit ses propres réservations, annulables même dans moins de 24 h', async () => {
    await ajouterReservationDeTest(donnees.membres.chef, donnees.creneaux.murCeSoir);
    const resultat = await lister('chef');
    expect(resultat.membreVise).toBeNull();
    expect(resultat.reservations).toHaveLength(1);
    expect(resultat.reservations[0]).toMatchObject({ creneauId: donnees.creneaux.murCeSoir, annulable: true, remarque: null });
  });

  it('voit celles d’un membre qu’il désigne, toutes annulables pour lui sauf la séance en cours', async () => {
    const resultat = await lister('chef', donnees.membres.lea);
    expect(resultat.membreVise).toEqual({ id: donnees.membres.lea, nom: 'Léa Martin' });
    expect(resultat.reservations.map((r) => [r.id, r.annulable])).toEqual([
      [reservationsDeLea.commence, false],
      [reservationsDeLea.murCeSoir, true],
      [reservationsDeLea.salleDemain, true],
      [reservationsDeLea.falaise, true],
    ]);
  });

  it('un membre visé introuvable, ou qui est le responsable lui-même : refus', async () => {
    expect((await appeler('chef', 999_999)).isError).toBe(true);
    expect((await appeler('chef', donnees.membres.chef)).isError).toBe(true);
  });
});

describe('garde-fous', () => {
  it('un membre qui désigne un autre membre : refus, écrit au journal', async () => {
    const reponse = await appeler('tom', donnees.membres.lea);
    expect(reponse.isError).toBe(true);
    expect(reponse.structuredContent).toBeUndefined();
    expect((await lignesDuJournal('refus_garde_fou')).at(-1)).toMatchObject({
      garde: 'membre_vise',
      outil: 'mes_reservations',
      membreViseId: donnees.membres.lea,
    });
  });

  it('un membre qui se désigne lui-même : refus aussi, le paramètre est réservé au responsable', async () => {
    expect((await appeler('lea', donnees.membres.lea)).isError).toBe(true);
  });

  it('un jeton au nom d’un membre inexistant : refus, écrit au journal sans membre', async () => {
    const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
    fermetures.push(fermer);
    const reponse = await mesReservations({}, identite(999_999, 'membre'), dependances);
    expect(reponse.isError).toBe(true);
    expect((await lignesDuJournal('refus_garde_fou')).at(-1)).toEqual({
      garde: 'membre_inconnu',
      outil: 'mes_reservations',
      membreIdDuJeton: 999_999,
    });
  });

  it('un jeton « responsable » au nom d’un membre : refus', async () => {
    const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
    fermetures.push(fermer);
    const reponse = await mesReservations({ membreViseId: donnees.membres.zoe }, identite(donnees.membres.lea, 'responsable'), dependances);
    expect(reponse.isError).toBe(true);
    expect((await lignesDuJournal('refus_garde_fou')).at(-1)).toMatchObject({ garde: 'membre_inconnu', outil: 'mes_reservations' });
  });
});
