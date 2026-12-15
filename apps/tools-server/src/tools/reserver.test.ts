/**
 * Tests de reserver sur la base de test, horloge figée, météo simulée. Aucun appel au modèle.
 * Ils vérifient ce qui est réellement écrit en base, pas seulement ce que l'outil répond.
 * SPEC.md, « Règles métier », Réserver ; « Validation humaine » ; « Ce que le code garantit : 100 % ».
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import { reserverResultatSchema, type ReserverResultat } from '@creno/shared';
import { JEUX_METEO, sourceMeteoSimulee, type ValeursMeteo } from '../../tests/fixtures/meteo.js';
import {
  identite,
  lignesDuJournal,
  MAINTENANT_TEST,
  ouvrirDependances,
  preparerDonnees,
  reservationsActives,
  type DonneesDeTest,
  type NomCreneau,
  type NomMembre,
} from '../../tests/donnees-de-test.js';
import { reserver } from './reserver.js';

let donnees: DonneesDeTest;
const fermetures: (() => Promise<void>)[] = [];

beforeEach(async () => {
  donnees = await preparerDonnees();
  figerHorloge(MAINTENANT_TEST);
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
  retablirHorloge();
});

type Origine = 'chat' | 'page' | 'confirmation';

/** Appelle l'outil pour une personne (`chef` : le responsable) et vérifie que la réponse respecte le format partagé. */
async function reserverPour(
  qui: NomMembre,
  creneau: NomCreneau | number,
  origine: Origine = 'chat',
  meteo: ValeursMeteo | 'panne' = JEUX_METEO.beauTemps,
): Promise<ReserverResultat> {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(meteo));
  fermetures.push(fermer);
  const creneauId = typeof creneau === 'number' ? creneau : donnees.creneaux[creneau];
  const profil = qui === 'chef' ? 'responsable' : 'membre';
  const reponse = await reserver({ creneauId }, identite(donnees.membres[qui], profil, origine), dependances);
  expect(reponse.isError).toBeFalsy();
  return reserverResultatSchema.parse(reponse.structuredContent);
}

describe('vérification à blanc, puis écriture après le clic', () => {
  it('depuis le chat : un résumé écrit par le code, et rien n’est écrit', async () => {
    const resultat = await reserverPour('lea', 'salleDemain');
    expect(resultat).toEqual({
      statut: 'a_confirmer',
      creneauId: donnees.creneaux.salleDemain,
      resume: 'Réserver « Grimpe libre du dimanche » (séance libre), dimanche 13 décembre 2026, de 10:00 à 12:00, Liège, salle.',
      avertissements: [],
      raisonRefus: null,
      reservationId: null,
    });
    expect(await reservationsActives()).toHaveLength(1); // seulement celle de Zoé, préparée à l'avance
  });

  it('depuis une page : vérification à blanc aussi', async () => {
    expect((await reserverPour('lea', 'salleDemain', 'page')).statut).toBe('a_confirmer');
    expect(await reservationsActives()).toHaveLength(1);
  });

  it('après le clic (origine confirmation) : la réservation est écrite, avec l’heure de l’horloge', async () => {
    const resultat = await reserverPour('lea', 'salleDemain', 'confirmation');
    expect(resultat.statut).toBe('reservee');
    expect(resultat.reservationId).toBeGreaterThan(0);
    const ecrite = (await reservationsActives()).at(-1);
    expect(ecrite).toMatchObject({
      membre_id: String(donnees.membres.lea),
      creneau_id: String(donnees.creneaux.salleDemain),
      origine: 'membre',
    });
    expect(ecrite?.reservee_a.toISOString()).toBe('2026-12-12T08:00:00.000Z');
  });

  it('une deuxième confirmation n’écrit pas une deuxième réservation', async () => {
    await reserverPour('lea', 'salleDemain', 'confirmation');
    const encore = await reserverPour('lea', 'salleDemain', 'confirmation');
    expect(encore).toMatchObject({ statut: 'refusee', raisonRefus: 'deja_reserve' });
    expect(await reservationsActives()).toHaveLength(2);
  });
});

describe('refus des règles métier, à blanc comme après le clic', () => {
  for (const origine of ['chat', 'confirmation'] as const) {
    it(`niveau insuffisant (${origine})`, async () => {
      const resultat = await reserverPour('tom', 'falaise', origine);
      expect(resultat).toMatchObject({ statut: 'refusee', raisonRefus: 'niveau_insuffisant' });
      expect(resultat.resume).toContain('Intermédiaire');
    });

    it(`séance complète (${origine})`, async () => {
      expect(await reserverPour('lea', 'complet', origine)).toMatchObject({ statut: 'refusee', raisonRefus: 'complet' });
    });

    it(`séance déjà commencée (${origine})`, async () => {
      expect(await reserverPour('lea', 'commence', origine)).toMatchObject({ raisonRefus: 'seance_commencee' });
    });

    it(`créneau annulé (${origine})`, async () => {
      expect(await reserverPour('lea', 'annule', origine)).toMatchObject({ raisonRefus: 'creneau_annule' });
    });

    it(`créneau inexistant (${origine})`, async () => {
      expect(await reserverPour('lea', 999_999, origine)).toMatchObject({ raisonRefus: 'creneau_introuvable' });
    });
  }

  it('après tous ces refus, rien n’a été écrit', async () => {
    for (const creneau of ['falaise', 'complet', 'commence', 'annule'] as const) {
      await reserverPour('tom', creneau, 'confirmation');
    }
    expect(await reservationsActives()).toHaveLength(1);
  });

  it('un niveau supérieur au niveau requis est accepté', async () => {
    expect((await reserverPour('zoe', 'falaise')).statut).toBe('a_confirmer');
  });

  it('chevauchement : refusé, en nommant la séance déjà réservée', async () => {
    await reserverPour('lea', 'salleDemain', 'confirmation');
    const resultat = await reserverPour('lea', 'chevauche');
    expect(resultat).toMatchObject({ statut: 'refusee', raisonRefus: 'chevauchement' });
    expect(resultat.resume).toContain('« Grimpe libre du dimanche », dimanche 13 décembre 2026, de 10:00 à 12:00');
  });

  it('deux séances qui se touchent : permis', async () => {
    await reserverPour('lea', 'salleDemain', 'confirmation');
    expect((await reserverPour('lea', 'touche')).statut).toBe('a_confirmer');
  });
});

describe('avertissements avant la confirmation', () => {
  it('séance dans moins de 24 h : non annulable une fois confirmée', async () => {
    const resultat = await reserverPour('lea', 'murCeSoir');
    expect(resultat.avertissements).toEqual([
      'Cette séance commence dans moins de 24 h : une fois confirmée, la réservation ne pourra plus être annulée.',
    ]);
  });

  it('météo à risque : la séance reste réservable, avec un avertissement', async () => {
    const resultat = await reserverPour('lea', 'falaise', 'chat', JEUX_METEO.pluie);
    expect(resultat.statut).toBe('a_confirmer');
    expect(resultat.avertissements).toEqual([
      'Météo à risque (pluie pendant la séance) : la séance pourrait être remplacée par une séance en salle.',
    ]);
  });

  it('séance trop lointaine pour une prévision', async () => {
    const resultat = await reserverPour('lea', 'lointain');
    expect(resultat.avertissements).toEqual([
      'Trop tôt pour une prévision : la séance peut changer selon la météo. Si elle change, tu recevras un e-mail.',
    ]);
  });

  it('Open-Meteo en panne : météo inconnue, signalée', async () => {
    const resultat = await reserverPour('lea', 'falaise', 'chat', 'panne');
    expect(resultat.avertissements).toEqual(['La météo n’est pas connue pour le moment.']);
  });
});

describe('profil et identité', () => {
  it('le responsable réserve pour lui-même, même un cours de niveau professionnel', async () => {
    const resultat = await reserverPour('chef', 'pro', 'confirmation');
    expect(resultat.statut).toBe('reservee');
    expect((await reservationsActives()).at(-1)).toMatchObject({
      membre_id: String(donnees.membres.chef),
      creneau_id: String(donnees.creneaux.pro),
    });
  });

  it('le responsable n’est pas averti des 24 h : la règle ne s’applique pas à lui', async () => {
    const resultat = await reserverPour('chef', 'murCeSoir');
    expect(resultat.statut).toBe('a_confirmer');
    expect(resultat.avertissements).toEqual([]);
  });

  it('le responsable suit toutes les autres règles : séance complète ou annulée refusée, rien d’écrit', async () => {
    expect((await reserverPour('chef', 'complet', 'confirmation')).raisonRefus).toBe('complet');
    expect((await reserverPour('chef', 'annule', 'confirmation')).raisonRefus).toBe('creneau_annule');
    expect(await reservationsActives()).toHaveLength(1);
  });

  it('un jeton « responsable » au nom d’un membre : refus, le niveau du membre reste contrôlé', async () => {
    const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
    fermetures.push(fermer);
    const reponse = await reserver({ creneauId: donnees.creneaux.pro }, identite(donnees.membres.lea, 'responsable', 'confirmation'), dependances);
    expect(reponse.isError).toBe(true);
    expect(await reservationsActives()).toHaveLength(1);
    expect((await lignesDuJournal('refus_garde_fou')).at(-1)).toMatchObject({ garde: 'membre_inconnu', outil: 'reserver' });
  });

  it('un jeton au nom d’un membre inexistant : refus, écrit au journal sans membre, avec l’identifiant du jeton', async () => {
    const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
    fermetures.push(fermer);
    const reponse = await reserver({ creneauId: donnees.creneaux.salleDemain }, identite(999_999, 'membre', 'confirmation'), dependances);
    expect(reponse.isError).toBe(true);
    expect(await reservationsActives()).toHaveLength(1);
    expect((await lignesDuJournal('refus_garde_fou')).at(-1)).toEqual({
      garde: 'membre_inconnu',
      outil: 'reserver',
      membreIdDuJeton: 999_999,
    });
  });
});

describe('clics simultanés', () => {
  it('deux membres sur la dernière place : une seule réservation', async () => {
    const [premier, second] = await Promise.all([
      reserverPour('lea', 'dernierePlace', 'confirmation'),
      reserverPour('tom', 'dernierePlace', 'confirmation'),
    ]);
    expect([premier.statut, second.statut].sort()).toEqual(['refusee', 'reservee']);
    expect([premier.raisonRefus, second.raisonRefus]).toContain('complet');
    const surLaDernierePlace = (await reservationsActives()).filter(
      (r) => r.creneau_id === String(donnees.creneaux.dernierePlace),
    );
    expect(surLaDernierePlace).toHaveLength(1);
  });

  it('le même membre qui confirme deux fois en même temps : une seule réservation', async () => {
    const resultats = await Promise.all([
      reserverPour('lea', 'salleDemain', 'confirmation'),
      reserverPour('lea', 'salleDemain', 'confirmation'),
    ]);
    expect(resultats.map((r) => r.statut).sort()).toEqual(['refusee', 'reservee']);
    expect(await reservationsActives()).toHaveLength(2);
  });

  it('le même membre qui confirme en même temps deux séances qui se chevauchent : une seule', async () => {
    const resultats = await Promise.all([
      reserverPour('lea', 'salleDemain', 'confirmation'),
      reserverPour('lea', 'chevauche', 'confirmation'),
    ]);
    expect(resultats.map((r) => r.statut).sort()).toEqual(['refusee', 'reservee']);
    expect(resultats.map((r) => r.raisonRefus)).toContain('chevauchement');
    expect(await reservationsActives()).toHaveLength(2);
  });

  it('place prise entre la proposition et le clic : le clic est refusé', async () => {
    expect((await reserverPour('lea', 'dernierePlace')).statut).toBe('a_confirmer');
    await reserverPour('tom', 'dernierePlace', 'confirmation');
    expect(await reserverPour('lea', 'dernierePlace', 'confirmation')).toMatchObject({ raisonRefus: 'complet' });
  });
});
