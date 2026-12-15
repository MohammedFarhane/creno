/**
 * Sessions de connexion (SPEC.md, « Garde-fous retenus », Session, et « Tables techniques »).
 * Le cookie est un nombre tiré au hasard ; la base n'en garde que l'empreinte SHA-256 :
 * qui lit la table des sessions ne peut pas se faire passer pour quelqu'un.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { Identite } from '@creno/server-kit';
import { DUREE_SESSION_HEURES } from '../config/settings.js';
import * as requetes from '../db/requetes.js';

/** Nom du cookie de session. */
export const NOM_COOKIE_SESSION = 'creno_session';

/** Durée de vie de la session en millisecondes, pour la base comme pour le cookie. */
export const DUREE_SESSION_MS = DUREE_SESSION_HEURES * 60 * 60 * 1000;

export type Session = requetes.SessionLue;

/**
 * L'identité envoyée au serveur d'outils avec chaque appel, dans le jeton signé. Elle vient toujours de la session,
 * jamais d'un paramètre du modèle (CLAUDE.md, règle n° 3) : l'appelant ne choisit que l'origine de la demande,
 * le chat, une page ou le clic sur « Confirmer ».
 */
export function identiteDe(session: Session, origine: Identite['origine']): Identite {
  return { membreId: session.membre.id, profil: session.membre.profil, origine };
}

/** Ce qui accompagne chaque ligne du journal écrite pendant une session : la conversation en cours et la personne. */
export interface Trace {
  readonly conversationId: string;
  readonly membreId: number;
}

/** La trace d'une session, à joindre aux lignes du journal. */
export function traceDe(session: Session): Trace {
  return { conversationId: session.conversationId, membreId: session.membre.id };
}

/** Empreinte SHA-256 d'un cookie de session, en hexadécimal : c'est elle qui est stockée et cherchée. */
export function empreinteCookie(cookie: string): string {
  return createHash('sha256').update(cookie).digest('hex');
}

/**
 * Ouvre une session pour un membre qui vient de se connecter, avec une conversation neuve.
 * Le cookie (32 octets tirés au hasard) n'est rendu qu'ici, pour être envoyé au navigateur.
 *
 * @returns la valeur du cookie, jamais enregistrée en base.
 */
export async function ouvrirSession(db: pg.Pool, membreId: number, instant: Date): Promise<string> {
  const cookie = randomBytes(32).toString('base64url');
  await requetes.ajouterSession(db, {
    empreinte: empreinteCookie(cookie),
    membreId,
    conversationId: randomUUID(),
    creeeA: instant,
    expireA: new Date(instant.getTime() + DUREE_SESSION_MS),
  });
  return cookie;
}

/** La session d'un cookie, si elle est ouverte et pas encore expirée ; sinon `undefined`. */
export function lireSession(db: pg.Pool, cookie: string, instant: Date): Promise<Session | undefined> {
  return requetes.lireSessionValide(db, empreinteCookie(cookie), instant);
}

/**
 * Commence une nouvelle conversation : un numéro neuf, tiré au hasard par le code et gardé dans la session.
 * Le navigateur ne l'envoie ni ne le reçoit jamais : il ne peut pas le choisir.
 */
export async function nouvelleConversation(db: pg.Pool, sessionId: number): Promise<void> {
  await requetes.changerConversation(db, sessionId, randomUUID());
}
