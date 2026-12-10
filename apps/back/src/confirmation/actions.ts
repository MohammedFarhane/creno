/**
 * Mise en attente d'une action d'écriture proposée dans le chat (SPEC.md, « Validation humaine »).
 * Rien n'est écrit dans les créneaux ni les réservations ici : seul le clic sur « Confirmer » le fera.
 */
import { randomUUID } from 'node:crypto';
import { versIsoBruxelles } from '@creno/server-kit';
import type { ActionEnAttente } from '@creno/shared';
import type pg from 'pg';
import type { Session } from '../auth/sessions.js';
import { DUREE_ACTION_EN_ATTENTE_MINUTES } from '../config/settings.js';
import { dansUneTransaction } from '../db/pool.js';
import * as requetes from '../db/requetes.js';
import { empreinteAction } from './empreinte.js';

/**
 * Une écriture que le serveur d'outils a vérifiée à blanc. Le résumé et les avertissements sont écrits
 * par le serveur d'outils, jamais par le modèle : c'est ce texte que la personne confirme.
 */
export interface ActionProposee {
  readonly outil: string;
  readonly parametres: Record<string, unknown>;
  readonly resume: string;
  readonly avertissements: readonly string[];
}

/**
 * Met une action en attente pour la conversation de la session.
 *
 * La précédente action en attente de la conversation, s'il y en a une, est fermée dans la même transaction :
 * « remplacée », ou « expirée » si son délai était passé. L'identifiant est tiré au hasard : impossible
 * à deviner. L'action vaut 10 minutes (réglage `DUREE_ACTION_EN_ATTENTE_MINUTES`).
 *
 * @param secret clé de l'empreinte (`TOKEN_SECRET`).
 * @returns ce que le front affiche avec les boutons « Confirmer » et « Annuler ».
 */
export async function proposerAction(
  db: pg.Pool,
  secret: string,
  session: Session,
  proposition: ActionProposee,
  instant: Date,
): Promise<ActionEnAttente> {
  const contenu = {
    membreId: session.membre.id,
    conversationId: session.conversationId,
    outil: proposition.outil,
    parametres: proposition.parametres,
  };
  const id = randomUUID();
  const expireA = new Date(instant.getTime() + DUREE_ACTION_EN_ATTENTE_MINUTES * 60_000);
  await dansUneTransaction(db, async (client) => {
    await requetes.fermerActionDeLaConversation(client, session.conversationId, instant);
    await requetes.ajouterAction(client, { id, ...contenu, empreinte: empreinteAction(contenu, secret), creeeA: instant, expireA });
  });
  return { id, resume: proposition.resume, avertissements: [...proposition.avertissements], expireA: versIsoBruxelles(expireA) };
}
