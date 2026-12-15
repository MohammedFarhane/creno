/**
 * Tests de la route de la page « Coûts » (sous-étape 2.8) : consommation par jour, total, coût du jour face au
 * plafond, gardes et périodes refusées. Base de test, horloge figée, aucun appel au modèle ni au serveur d'outils.
 * SPEC.md, « Sur les pages » (décisions du 15 décembre 2026).
 */
import { creerJournal, figerHorloge, retablirHorloge, type TypeEvenement } from '@creno/server-kit';
import { coutsReponseSchema } from '@creno/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lignesDuJournal, MAINTENANT_TEST } from '../../tools-server/tests/donnees-de-test.js';
import { COUTS_PERIODE_MAX_JOURS, PLAFOND_JOUR_DOLLARS } from '../src/config/settings.js';
import { MODELE_INTERDIT } from './back-de-test.js';
import { demarrerChat, type ChatDeTest } from './chat-de-test.js';

let chat: ChatDeTest;
/** Cookies de session du responsable et d'un membre, ouverts une fois. */
let chef: string;
let lea: string;

/** La semaine des lignes préparées : du mardi 1er au lundi 7 décembre 2026. */
const SEMAINE = '/api/administration/couts?du=2026-12-01&au=2026-12-07';

/**
 * Ajoute une ligne au journal à un instant donné, comme si l'appel avait eu lieu à ce moment-là.
 * Le journal prend l'heure de l'horloge : on la fige à cet instant, puis on la remet à l'heure des tests.
 */
async function ligneAuJournal(
  qui: 'lea' | 'chef',
  instant: string,
  type: TypeEvenement,
  consommation: { tokensEntree: number; tokensSortie: number; coutDollars: number } | null,
): Promise<void> {
  figerHorloge(instant);
  await creerJournal(chat.db, []).ecrire({
    type,
    conversationId: null,
    membreId: chat.donnees.membres[qui],
    contenu: {},
    modele: consommation === null ? null : 'claude-haiku-5-5',
    tokensEntree: consommation?.tokensEntree ?? null,
    tokensSortie: consommation?.tokensSortie ?? null,
    coutDollars: consommation?.coutDollars ?? null,
  });
  figerHorloge(MAINTENANT_TEST);
}

beforeAll(async () => {
  chat = await demarrerChat();
  chat.utiliserModele(MODELE_INTERDIT); // la page n'appelle jamais le modèle
  figerHorloge(MAINTENANT_TEST); // samedi 12 décembre 2026, 9 h
  chef = await chat.seConnecter('chef');
  lea = await chat.seConnecter('lea');

  // Avant la semaine : le lundi 30 novembre à 23 h 30, heure de Bruxelles.
  await ligneAuJournal('lea', '2026-11-30T23:30:00+01:00', 'appel_modele', { tokensEntree: 9000, tokensSortie: 900, coutDollars: 0.9 });
  // Mardi 1er à 0 h 30 à Bruxelles : encore le 30 novembre en UTC (23 h 30). Il compte pour le 1er.
  await ligneAuJournal('lea', '2026-12-01T00:30:00+01:00', 'appel_modele', { tokensEntree: 300, tokensSortie: 30, coutDollars: 0.000045 });
  // Mercredi 2 : deux appels, et un message reçu, qui n'est pas un appel au modèle.
  await ligneAuJournal('lea', '2026-12-02T10:00:00+01:00', 'appel_modele', { tokensEntree: 1000, tokensSortie: 100, coutDollars: 0.00015 });
  await ligneAuJournal('lea', '2026-12-02T12:00:00+01:00', 'message_recu', null);
  await ligneAuJournal('lea', '2026-12-02T23:30:00+01:00', 'appel_modele', { tokensEntree: 2000, tokensSortie: 200, coutDollars: 0.0003 });
  // Jeudi 3 : un appel du responsable. Le tableau le compte.
  await ligneAuJournal('chef', '2026-12-03T15:00:00+01:00', 'appel_modele', { tokensEntree: 500, tokensSortie: 50, coutDollars: 0.000075 });
  // Après la semaine : le mardi 8 à 0 h 30 à Bruxelles, encore le lundi 7 en UTC.
  await ligneAuJournal('lea', '2026-12-08T00:30:00+01:00', 'appel_modele', { tokensEntree: 7000, tokensSortie: 700, coutDollars: 0.7 });

  // Aujourd'hui, samedi 12 : un appel de Léa, un du responsable ; la veille au soir, un autre de Léa.
  await ligneAuJournal('lea', '2026-12-11T23:30:00+01:00', 'appel_modele', { tokensEntree: 4000, tokensSortie: 400, coutDollars: 0.5 });
  await ligneAuJournal('lea', '2026-12-12T08:00:00+01:00', 'appel_modele', { tokensEntree: 2000, tokensSortie: 200, coutDollars: 0.25 });
  await ligneAuJournal('chef', '2026-12-12T08:30:00+01:00', 'appel_modele', { tokensEntree: 8000, tokensSortie: 800, coutDollars: 1 });
});

afterAll(async () => {
  retablirHorloge();
  await chat.fermer();
});

/** Lit une route et rend son statut et son corps. */
async function lire(cookie: string | null, chemin: string): Promise<{ statut: number; corps: unknown }> {
  const reponse = await chat.lire(cookie, chemin);
  return { statut: reponse.status, corps: await reponse.json() };
}

describe('consommation par jour', () => {
  it('une ligne par jour de la semaine, jours sans appel à zéro, puis le total', async () => {
    const { statut, corps } = await lire(chef, SEMAINE);
    expect(statut).toBe(200);
    const { jours, total } = coutsReponseSchema.parse(corps);
    const zero = { appels: 0, tokensEntree: 0, tokensSortie: 0, coutDollars: 0 };
    expect(jours).toEqual([
      { jour: '2026-12-01', appels: 1, tokensEntree: 300, tokensSortie: 30, coutDollars: 0.000045 },
      { jour: '2026-12-02', appels: 2, tokensEntree: 3000, tokensSortie: 300, coutDollars: 0.00045 },
      { jour: '2026-12-03', appels: 1, tokensEntree: 500, tokensSortie: 50, coutDollars: 0.000075 },
      { jour: '2026-12-04', ...zero },
      { jour: '2026-12-05', ...zero },
      { jour: '2026-12-06', ...zero },
      { jour: '2026-12-07', ...zero },
    ]);
    expect(total).toEqual({ appels: 4, tokensEntree: 3800, tokensSortie: 380, coutDollars: 0.00057 });
  });

  it('les jours vont de minuit à minuit à Bruxelles : un appel à 0 h 30 compte pour son jour, pas pour la veille en UTC', async () => {
    // Le 1er à 0 h 30 est dans la semaine ; le 8 à 0 h 30 n'y est pas, même si c'est encore le 7 en UTC.
    const { jours, total } = coutsReponseSchema.parse((await lire(chef, SEMAINE)).corps);
    expect(jours[0]).toMatchObject({ jour: '2026-12-01', appels: 1 });
    expect(jours[6]).toMatchObject({ jour: '2026-12-07', appels: 0 });
    expect(total.coutDollars).toBeLessThan(0.7); // ni l'appel du 30 novembre (0,90 $), ni celui du 8 (0,70 $)
  });

  it('le tableau compte aussi les appels du responsable', async () => {
    const { jours } = coutsReponseSchema.parse((await lire(chef, '/api/administration/couts?du=2026-12-12&au=2026-12-12')).corps);
    expect(jours).toEqual([{ jour: '2026-12-12', appels: 2, tokensEntree: 10000, tokensSortie: 1000, coutDollars: 1.25 }]);
  });
});

describe('coût du jour face au plafond', () => {
  it('aujourd’hui : seulement les conversations des membres, comme le plafond, et le plafond de settings.ts', async () => {
    // Léa a coûté 0,25 $ aujourd'hui ; ni l'appel du responsable (1 $) ni celui d'hier soir (0,50 $) ne comptent.
    const { aujourdhui } = coutsReponseSchema.parse((await lire(chef, SEMAINE)).corps);
    expect(aujourdhui).toEqual({ coutMembresDollars: 0.25, plafondDollars: PLAFOND_JOUR_DOLLARS });
  });
});

describe('gardes', () => {
  it('membre : 403, et une ligne au journal', async () => {
    const refusAvant = (await lignesDuJournal('refus_garde_fou')).length;
    const { statut, corps } = await lire(lea, SEMAINE);
    expect(statut).toBe(403);
    expect(corps).toEqual({ erreur: 'reserve_au_responsable', message: 'Cette page est réservée au responsable.' });
    expect((await lignesDuJournal('refus_garde_fou')).slice(refusAvant)).toEqual([
      { garde: 'responsable', route: '/administration/couts' },
    ]);
  });

  it('sans session : 401', async () => {
    expect((await chat.lire(null, SEMAINE)).status).toBe(401);
  });
});

describe('périodes refusées', () => {
  it.each([
    { cas: 'jour mal écrit', requete: 'du=01/12/2026&au=2026-12-07' },
    { cas: 'dernier jour absent', requete: 'du=2026-12-01' },
    { cas: 'paramètre en trop', requete: 'du=2026-12-01&au=2026-12-07&membreId=3' },
    { cas: 'période à l’envers', requete: 'du=2026-12-07&au=2026-12-01' },
    { cas: `plus de ${COUTS_PERIODE_MAX_JOURS} jours`, requete: 'du=2026-11-01&au=2026-12-02' },
  ])('$cas : 400 « Demande invalide. »', async ({ requete }) => {
    const { statut, corps } = await lire(chef, `/api/administration/couts?${requete}`);
    expect(statut).toBe(400);
    expect(corps).toEqual({ erreur: 'demande_invalide', message: 'Demande invalide.' });
  });

  it(`exactement ${COUTS_PERIODE_MAX_JOURS} jours : acceptée`, async () => {
    const { statut, corps } = await lire(chef, '/api/administration/couts?du=2026-11-01&au=2026-12-01');
    expect(statut).toBe(200);
    expect(coutsReponseSchema.parse(corps).jours).toHaveLength(COUTS_PERIODE_MAX_JOURS);
  });

  it('la raison du refus va au journal', async () => {
    const refusAvant = (await lignesDuJournal('refus_garde_fou')).length;
    await lire(chef, '/api/administration/couts?du=2026-12-07&au=2026-12-01');
    expect((await lignesDuJournal('refus_garde_fou')).slice(refusAvant)).toEqual([
      { garde: 'entree', raison: 'periode_hors_limites' },
    ]);
  });
});
