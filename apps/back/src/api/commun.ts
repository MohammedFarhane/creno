/**
 * Outils communs aux routes de l'API : dépendances, lecture du cookie, journal qui ne fait jamais échouer
 * une requête, réponses d'erreur. Toutes les erreurs ont la même forme : { erreur, message }.
 */
import type { Journal, EntreeJournal } from '@creno/server-kit';
import type { ErreurReponse } from '@creno/shared';
import type { Response } from 'express';
import type pg from 'pg';
import type { Modele } from '../agent/client.js';
import type { Session } from '../auth/sessions.js';
import type { ClientOutils } from '../tools-client/client-outils.js';

/** Ce dont les routes ont besoin. Les tests en fournissent d'autres (base de test, faux modèle). */
export interface Dependances {
  readonly db: pg.Pool;
  readonly journal: Journal;
  /** Origines permises pour les routes qui écrivent : l'adresse du front. */
  readonly originesPermises: readonly string[];
  /** Le modèle appelé par l'agent : Claude en production, un faux modèle dans les tests. */
  readonly modele: Modele;
  /** Le client du serveur d'outils, seule porte vers les créneaux et les réservations. */
  readonly outils: ClientOutils;
  /** Clé de l'empreinte des actions en attente : `TOKEN_SECRET`, jamais montrée ni journalisée. */
  readonly secretEmpreinte: string;
}

// La session lue par `exigerSession`, rangée dans res.locals pour les routes qui suivent.
declare global {
  namespace Express {
    interface Locals {
      session?: Session;
    }
  }
}

/** Valeur d'un cookie dans l'en-tête `Cookie`, ou `undefined`. */
export function lireCookie(entete: string | undefined, nom: string): string | undefined {
  for (const morceau of (entete ?? '').split(';')) {
    const [cle, ...reste] = morceau.trim().split('=');
    if (cle === nom) {
      return reste.join('=');
    }
  }
  return undefined;
}

/** Ajoute une ligne au journal. Un journal indisponible est signalé dans la console, sans faire échouer la requête. */
export async function journaliser(journal: Journal, entree: EntreeJournal): Promise<void> {
  await journal.ecrire(entree).catch((echec: unknown) => {
    console.error(`Journal indisponible : ${echec instanceof Error ? echec.message : String(echec)}`);
  });
}

/** Envoie une erreur au format commun. */
export function repondreErreur(reponse: Response, statut: number, erreur: string, message: string): void {
  const corps: ErreurReponse = { erreur, message };
  reponse.status(statut).json(corps);
}

/**
 * Refuse une demande mal formée d'une page : 400 « Demande invalide. », et la raison va au journal.
 * Rien d'autre n'est fait : ni appel au serveur d'outils, ni lecture des données demandées.
 */
export async function refuserDemandeInvalide(
  dependances: Dependances,
  session: Session,
  reponse: Response,
  raison: string,
): Promise<void> {
  await journaliser(dependances.journal, {
    type: 'refus_garde_fou',
    conversationId: session.conversationId,
    membreId: session.membre.id,
    contenu: { garde: 'entree', raison },
  });
  repondreErreur(reponse, 400, 'demande_invalide', 'Demande invalide.');
}

/** La session de la requête, posée par `exigerSession`. Appelée ailleurs, c'est une erreur de programmation. */
export function sessionDe(reponse: Response): Session {
  const session = reponse.locals.session;
  if (session === undefined) {
    throw new Error('Route sans exigerSession : la session est absente.');
  }
  return session;
}
