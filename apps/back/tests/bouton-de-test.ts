/**
 * Aides des tests du bouton « Confirmer » : faire proposer une réservation par le faux modèle, cliquer,
 * et lire ce qui est réellement en base (statut de l'action, réservations écrites).
 */
import { chatReponseSchema, confirmationReponseSchema, type ActionEnAttente } from '@creno/shared';
import { expect } from 'vitest';
import { reservationsActives } from '../../tools-server/tests/donnees-de-test.js';
import { MODELE_INTERDIT } from './back-de-test.js';
import type { ChatDeTest } from './chat-de-test.js';
import { demandeOutils, fauxModele, reponseTexte, type Etape } from './faux-modele.js';

/** Appel de `reserver` demandé par le faux modèle. */
export const reserver = (creneauId: number) => ({ nom: 'reserver', parametres: { creneauId } });

/** Phrase du faux modèle après une vérification à blanc. */
export const PHRASE_PROPOSITION = 'Clique sur « Confirmer » pour réserver.';

/**
 * Envoie un message où le faux modèle joue ces étapes. Le modèle est ensuite interdit :
 * un clic ne doit jamais l'appeler.
 */
export async function message(chat: ChatDeTest, cookie: string, etapes: Etape[], texte = 'Je veux réserver') {
  const modele = fauxModele(etapes);
  chat.utiliserModele(modele);
  const reponse = await chat.envoyer(cookie, { message: texte });
  chat.utiliserModele(MODELE_INTERDIT);
  expect(reponse.status).toBe(200);
  return { corps: chatReponseSchema.parse(await reponse.json()), modele };
}

/** Le faux modèle propose de réserver ce créneau. @returns l'action affichée avec les boutons. */
export async function proposer(chat: ChatDeTest, cookie: string, creneauId: number): Promise<ActionEnAttente> {
  const { corps } = await message(chat, cookie, [demandeOutils([reserver(creneauId)]), reponseTexte(PHRASE_PROPOSITION)]);
  expect(corps.actionEnAttente).not.toBeNull();
  return corps.actionEnAttente as ActionEnAttente;
}

/** Clic attendu en 200. @returns la réponse lue avec le schéma partagé. */
export async function cliquer(chat: ChatDeTest, cookie: string, actionId: string, decision: 'confirmer' | 'annuler' = 'confirmer') {
  const reponse = await chat.cliquer(cookie, { actionId, decision });
  expect(reponse.status).toBe(200);
  return confirmationReponseSchema.parse(await reponse.json());
}

/** Statut d'une action, lu en base. */
export async function statutDe(chat: ChatDeTest, actionId: string): Promise<string | undefined> {
  const { rows } = await chat.db.query<{ statut: string }>('SELECT statut FROM actions_en_attente WHERE id = $1', [actionId]);
  return rows[0]?.statut;
}

/** Réservations actives de ce membre sur ce créneau : ce qui est réellement écrit. */
export async function reservationsDe(chat: ChatDeTest, qui: 'lea' | 'tom' | 'zoe' | 'chef', creneauId: number) {
  return (await reservationsActives()).filter(
    (ligne) => Number(ligne.membre_id) === chat.donnees.membres[qui] && Number(ligne.creneau_id) === creneauId,
  );
}

/** Appels envoyés au serveur d'outils au nom du bouton, depuis une position de l'espion. */
export function appelsDuBouton(chat: ChatDeTest, depuis: number) {
  return chat.appelsOutils.slice(depuis).filter((appel) => appel.identite.origine === 'confirmation');
}
