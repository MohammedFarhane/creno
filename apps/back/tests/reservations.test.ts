/**
 * Tests des réservations dans le chat, en vrai HTTP jusqu'au serveur d'outils, à la base et au Mailpit de test :
 * cartes de `mes_reservations`, annulation et modification proposées puis confirmées par le bouton.
 * SPEC.md, « Dans le chat », « Annuler et modifier » et « Validation humaine ». Faux modèle, horloge figée.
 */
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import { mesReservationsResultatSchema, type ActionEnAttente } from '@creno/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { courriersRecus } from '../../tools-server/tests/boite-mail.js';
import {
  ajouterReservationDeTest,
  lignesDuJournal,
  MAINTENANT_TEST,
  statutsDesReservations,
} from '../../tools-server/tests/donnees-de-test.js';
import { MODELE_INTERDIT } from './back-de-test.js';
import { cliquer, message, proposer, statutDe } from './bouton-de-test.js';
import { demarrerChat, type ChatDeTest } from './chat-de-test.js';
import { demandeOutils, reponseTexte, resultatsOutils } from './faux-modele.js';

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

const PHRASE = 'Clique sur « Confirmer » si c’est bien ça.';

/** Le faux modèle appelle un seul outil, puis répond la phrase. @returns l'action affichée avec les boutons. */
async function proposerEcriture(cookie: string, nom: string, parametres: Record<string, unknown>): Promise<ActionEnAttente> {
  const { corps } = await message(chat, cookie, [demandeOutils([{ nom, parametres }]), reponseTexte(PHRASE)]);
  expect(corps.actionEnAttente).not.toBeNull();
  return corps.actionEnAttente as ActionEnAttente;
}

/** Paramètres gardés en base pour le clic : ce que le bouton rejouera. */
async function parametresDe(actionId: string): Promise<unknown> {
  const { rows } = await chat.db.query<{ parametres: unknown }>('SELECT parametres FROM actions_en_attente WHERE id = $1', [actionId]);
  return rows[0]?.parametres;
}

/** E-mails reçus par cette adresse, avec ce sujet exact. */
async function courriersPour(adresse: string, sujet: string) {
  return (await courriersRecus()).filter((courrier) => courrier.destinataires.includes(adresse) && courrier.sujet === sujet);
}

describe('cartes des réservations', () => {
  it('`mes_reservations` : les cartes sont le résultat du serveur d’outils, sans action à confirmer', async () => {
    const lea = await chat.seConnecter('lea');
    const premiere = await ajouterReservationDeTest(chat.donnees.membres.lea, await chat.creerCreneau());
    const seconde = await ajouterReservationDeTest(chat.donnees.membres.lea, await chat.creerCreneau());

    const { corps, modele } = await message(
      chat,
      lea,
      [demandeOutils([{ nom: 'mes_reservations', parametres: {} }]), reponseTexte('Voici tes séances.')],
      'Quelles sont mes séances ?',
    );

    const [resultat] = resultatsOutils(modele.demandes[1]);
    const rendu = mesReservationsResultatSchema.parse(JSON.parse(resultat?.texte.split('\n')[1] ?? ''));
    expect(corps.reservations).toEqual(rendu);
    expect(corps.reservations?.membreVise).toBeNull();
    expect(corps.reservations?.reservations.map((reservation) => reservation.id)).toEqual(expect.arrayContaining([premiere, seconde]));
    expect(corps.texte).toBe('Voici tes séances.');
    expect(corps.creneaux).toEqual([]);
    expect(corps.actionEnAttente).toBeNull();
  });

  it('sans `mes_reservations` dans ce message : pas de cartes de réservations', async () => {
    const { corps } = await message(chat, await chat.seConnecter('lea'), [reponseTexte('Bonjour !')], 'Bonjour');
    expect(corps.reservations).toBeNull();
  });
});

describe('annuler depuis le chat', () => {
  it('« toutes » : le bouton garde la liste précise ; une réservation ajoutée avant le clic n’est pas annulée', async () => {
    const tom = await chat.seConnecter('tom');
    const r1 = await ajouterReservationDeTest(chat.donnees.membres.tom, await chat.creerCreneau());
    const r2 = await ajouterReservationDeTest(chat.donnees.membres.tom, await chat.creerCreneau());

    const action = await proposerEcriture(tom, 'annuler_reservation', { reservations: 'toutes' });
    expect(action.resume).toMatch(/^Annuler tes 2 réservations :\n- /);
    expect(await parametresDe(action.id)).toEqual({ reservations: [r1, r2] });

    const r3 = await ajouterReservationDeTest(chat.donnees.membres.tom, await chat.creerCreneau());
    const reponse = await cliquer(chat, tom, action.id);

    expect(reponse.resultat).toBe('effectue');
    expect(reponse.texte).toMatch(/^2 réservations annulées :\n- /);
    expect(await statutsDesReservations([r1, r2, r3])).toEqual(['annulee', 'annulee', 'active']);
    expect(await courriersPour('tom@example.org', '2 réservations annulées')).toHaveLength(1);
    expect(await lignesDuJournal('clic_bouton')).toContainEqual({
      actionId: action.id,
      decision: 'confirmer',
      resultat: 'effectue',
      raison: 'annulees',
    });
  });

  it('réservation déjà annulée ailleurs avant le clic : refusé, texte du serveur d’outils sans répétition', async () => {
    const reservation = await ajouterReservationDeTest(chat.donnees.membres.lea, await chat.creerCreneau());
    const lea = await chat.seConnecter('lea');
    const action = await proposerEcriture(lea, 'annuler_reservation', { reservations: [reservation] });

    // Une autre fenêtre (autre conversation) annule la même réservation la première.
    const ailleurs = await chat.seConnecter('lea');
    expect((await cliquer(chat, ailleurs, (await proposerEcriture(ailleurs, 'annuler_reservation', { reservations: [reservation] })).id)).resultat).toBe(
      'effectue',
    );

    expect(await cliquer(chat, lea, action.id)).toEqual({
      resultat: 'refuse',
      texte: 'Cette demande vise une réservation qui ne fait pas partie de tes réservations actives. Rien n’est annulé.',
    });
    expect(await statutDe(chat, action.id)).toBe('refusee');
  });

  it('le responsable annule pour un membre : le bouton garde le membre visé, seul le membre reçoit l’avis', async () => {
    const reservation = await ajouterReservationDeTest(chat.donnees.membres.zoe, await chat.creerCreneau());
    const chef = await chat.seConnecter('chef');
    const zoe = chat.donnees.membres.zoe;

    const { corps } = await message(chat, chef, [
      demandeOutils([{ nom: 'mes_reservations', parametres: { membreViseId: zoe } }]),
      reponseTexte('Voici les séances de Zoé.'),
    ]);
    expect(corps.reservations?.membreVise).toEqual({ id: zoe, nom: 'Zoé Lambert' });

    const action = await proposerEcriture(chef, 'annuler_reservation', { reservations: [reservation], membreViseId: zoe });
    expect(await parametresDe(action.id)).toEqual({ reservations: [reservation], membreViseId: zoe });
    const reponse = await cliquer(chat, chef, action.id);

    expect(reponse.resultat).toBe('effectue');
    expect(reponse.texte).toMatch(/^Annulé pour Zoé Lambert : /);
    expect(await statutsDesReservations([reservation])).toEqual(['annulee']);
    const avis = (await courriersRecus()).filter((courrier) => courrier.sujet.startsWith('Réservation annulée par le responsable'));
    expect(avis.map((courrier) => courrier.destinataires)).toEqual([['zoe@example.org']]);
  });
});

describe('modifier depuis le chat', () => {
  it('confirmé : nouvelle séance réservée, ancienne annulée, texte du serveur d’outils, e-mail au membre', async () => {
    const ancienne = await ajouterReservationDeTest(chat.donnees.membres.lea, await chat.creerCreneau());
    const nouveau = await chat.creerCreneau();
    const lea = await chat.seConnecter('lea');

    const action = await proposerEcriture(lea, 'modifier_reservation', { reservationId: ancienne, creneauId: nouveau });
    expect(await parametresDe(action.id)).toEqual({ reservationId: ancienne, creneauId: nouveau });
    const reponse = await cliquer(chat, lea, action.id);

    expect(reponse.resultat).toBe('effectue');
    expect(reponse.texte).toMatch(/^Réservation modifiée : .+\.\nAncienne réservation annulée : .+\.$/);
    expect(await statutsDesReservations([ancienne])).toEqual(['annulee']);
    const modifiees = (await courriersRecus()).filter((courrier) => courrier.sujet.startsWith('Réservation modifiée : '));
    expect(modifiees.map((courrier) => courrier.destinataires)).toEqual([['lea@example.org']]);
    expect(await lignesDuJournal('clic_bouton')).toContainEqual({
      actionId: action.id,
      decision: 'confirmer',
      resultat: 'effectue',
      raison: 'modifiee',
    });
  });

  it('la nouvelle séance se remplit avant le clic : refusé, l’ancienne réservation est gardée', async () => {
    const ancienne = await ajouterReservationDeTest(chat.donnees.membres.lea, await chat.creerCreneau());
    const nouveau = await chat.creerCreneau(1);
    const lea = await chat.seConnecter('lea');
    const action = await proposerEcriture(lea, 'modifier_reservation', { reservationId: ancienne, creneauId: nouveau });

    const zoe = await chat.seConnecter('zoe');
    expect((await cliquer(chat, zoe, (await proposer(chat, zoe, nouveau)).id)).resultat).toBe('effectue');

    expect(await cliquer(chat, lea, action.id)).toEqual({
      resultat: 'refuse',
      texte: 'Cette séance est complète. Rien n’a été modifié : ta réservation actuelle est gardée.',
    });
    expect(await statutsDesReservations([ancienne])).toEqual(['active']);
    expect(await statutDe(chat, action.id)).toBe('refusee');
  });
});
