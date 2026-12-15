/**
 * Les créneaux du responsable dans le chat, du message au clic : ajouter, modifier, annuler (sous-étape 2.4b).
 * Faux modèle, vrai serveur d'outils sur la base de test, Mailpit de test. Aucun appel au vrai modèle.
 * SPEC.md, « Le responsable et ses créneaux » et « Validation humaine » (décisions du 14 décembre 2026).
 */
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import type { ActionEnAttente } from '@creno/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ouvrirPool } from '../../tools-server/tests/base-de-test.js';
import { courriersRecus } from '../../tools-server/tests/boite-mail.js';
import {
  ajouterReservationDeTest,
  creneauEnBase,
  idLieuDeTest,
  MAINTENANT_TEST,
  nombreDeLignes,
  statutsDesReservations,
} from '../../tools-server/tests/donnees-de-test.js';
import { MODELE_INTERDIT } from './back-de-test.js';
import { cliquer, message } from './bouton-de-test.js';
import { demarrerChat, type ChatDeTest } from './chat-de-test.js';
import { demandeOutils, reponseTexte } from './faux-modele.js';

let chat: ChatDeTest;

beforeAll(async () => {
  chat = await demarrerChat();
});

beforeEach(() => {
  figerHorloge(MAINTENANT_TEST);
  chat.utiliserModele(MODELE_INTERDIT);
});

afterAll(async () => {
  retablirHorloge();
  await chat.fermer();
});

/** Le faux modèle du responsable appelle un seul outil, puis invite à cliquer. @returns l'action affichée. */
async function proposerPourLeResponsable(cookie: string, nom: string, parametres: Record<string, unknown>): Promise<ActionEnAttente> {
  const { corps } = await message(chat, cookie, [demandeOutils([{ nom, parametres }]), reponseTexte('Clique sur « Confirmer ».')]);
  expect(corps.actionEnAttente).not.toBeNull();
  return corps.actionEnAttente as ActionEnAttente;
}

/** E-mails reçus par cette adresse dont le sujet commence ainsi. */
async function courriersPour(adresse: string, debutSujet: string) {
  return (await courriersRecus()).filter((courrier) => courrier.destinataires.includes(adresse) && courrier.sujet.startsWith(debutSujet));
}

describe('ajouter un créneau', () => {
  it('proposé avec le résumé du serveur, écrit seulement au clic', async () => {
    const chef = await chat.seConnecter('chef');
    const parametres = {
      titre: 'Cours du test back',
      type: 'cours',
      lieuId: await idLieuDeTest('Namur', 'salle'),
      jour: '2026-12-21',
      heureDebut: '18:00',
      heureFin: '20:00',
      niveauRequis: 'debutant',
      nombrePlaces: 6,
    };
    const avant = await nombreDeLignes('creneaux');
    const action = await proposerPourLeResponsable(chef, 'ajouter_creneau', parametres);
    expect(action.resume).toBe(
      'Ajouter « Cours du test back » (cours), lundi 21 décembre 2026, de 18:00 à 20:00, Namur, salle ; niveau Débutant, 6 places.',
    );
    expect(await nombreDeLignes('creneaux')).toBe(avant);

    const reponse = await cliquer(chat, chef, action.id);
    expect(reponse.resultat).toBe('effectue');
    expect(reponse.texte).toMatch(/^Ajouté : « Cours du test back »/);
    expect(await nombreDeLignes('creneaux')).toBe(avant + 1);
  });
});

describe('modifier un créneau', () => {
  it('confirmé : créneau changé, réservation gardée, e-mail à l’inscrit avec ce qui change', async () => {
    const creneau = await chat.creerCreneau();
    const deTom = await ajouterReservationDeTest(chat.donnees.membres.tom, creneau);
    const chef = await chat.seConnecter('chef');

    const action = await proposerPourLeResponsable(chef, 'modifier_creneau', { creneauId: creneau, nombrePlaces: 12 });
    expect(action.resume).toContain('- Places : 12 (au lieu de 8)');
    const reponse = await cliquer(chat, chef, action.id);

    expect(reponse.resultat).toBe('effectue');
    expect(reponse.texte).toMatch(/^Modifié : /);
    expect((await creneauEnBase(creneau))?.nombre_places).toBe(12);
    expect(await statutsDesReservations([deTom])).toEqual(['active']);
    const avis = await courriersPour('tom@example.org', 'Séance modifiée');
    expect(avis).toHaveLength(1);
    expect(avis[0]?.texte).toContain('- Places : 12 (au lieu de 8)');
  });
});

describe('annuler un créneau', () => {
  it('confirmé : créneau et réservation annulés, e-mail à l’inscrit', async () => {
    const creneau = await chat.creerCreneau();
    const deLea = await ajouterReservationDeTest(chat.donnees.membres.lea, creneau);
    const chef = await chat.seConnecter('chef');

    const action = await proposerPourLeResponsable(chef, 'annuler_creneau', { creneauId: creneau });
    expect(action.resume).toContain('Sa réservation sera annulée et l’inscrit prévenu par e-mail.');
    const reponse = await cliquer(chat, chef, action.id);

    expect(reponse.resultat).toBe('effectue');
    expect(reponse.texte).toMatch(/^Annulé : .*\n1 réservation annulée\.$/);
    expect((await creneauEnBase(creneau))?.statut).toBe('annule');
    expect(await statutsDesReservations([deLea])).toEqual(['annulee']);
    expect(await courriersPour('lea@example.org', 'Séance annulée')).toHaveLength(1);
  });

  it('annulé ailleurs avant le clic : refusé, texte du serveur, rien d’envoyé', async () => {
    const creneau = await chat.creerCreneau();
    const deLea = await ajouterReservationDeTest(chat.donnees.membres.lea, creneau);
    const chef = await chat.seConnecter('chef');
    const action = await proposerPourLeResponsable(chef, 'annuler_creneau', { creneauId: creneau });

    const admin = ouvrirPool('admin');
    await admin.query("UPDATE creneaux SET statut = 'annule_meteo' WHERE id = $1", [creneau]);
    await admin.end();
    const recusAvant = (await courriersRecus()).length;

    expect(await cliquer(chat, chef, action.id)).toEqual({ resultat: 'refuse', texte: 'Ce créneau est déjà annulé. Rien n’a été annulé.' });
    expect(await statutsDesReservations([deLea])).toEqual(['active']);
    expect((await courriersRecus()).length).toBe(recusAvant);
  });
});
