/**
 * Requêtes écrites à l'avance du back : membres, connexion, sessions, journal et actions en attente.
 * Toutes sont paramétrées ($1, $2…). Le compte du back n'a aucun accès aux créneaux ni aux réservations.
 */
import type { Niveau, Profil } from '@creno/shared';
import type pg from 'pg';

/** Identifiant d'un membre par son e-mail, sans tenir compte des majuscules ; `undefined` s'il n'existe pas. */
export async function idMembreParEmail(db: pg.Pool | pg.PoolClient, email: string): Promise<number | undefined> {
  const { rows } = await db.query<{ id: string }>('SELECT id FROM membres WHERE lower(email) = lower($1)', [email]);
  const ligne = rows[0];
  return ligne === undefined ? undefined : Number(ligne.id);
}

/** Ajoute un membre avec l'empreinte de son mot de passe. @returns son identifiant. */
export async function ajouterMembre(
  client: pg.PoolClient,
  membre: { nom: string; email: string; profil: Profil; niveau: Niveau | null; motDePasseHache: string },
): Promise<number> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO membres (nom, email, profil, niveau, mot_de_passe_hache)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [membre.nom, membre.email, membre.profil, membre.niveau, membre.motDePasseHache],
  );
  return Number(rows[0]?.id);
}

/**
 * Remplace l'empreinte du mot de passe et lève le blocage : compteur d'échecs à zéro, plus de date de blocage.
 * Le nom, le profil et le niveau ne changent pas.
 */
export async function remettreMotDePasse(client: pg.PoolClient, id: number, motDePasseHache: string): Promise<void> {
  await client.query(
    `UPDATE membres
        SET mot_de_passe_hache = $2, echecs_connexion = 0, bloque_jusqu_a = NULL
      WHERE id = $1`,
    [id, motDePasseHache],
  );
}

// --- Connexion (SPEC.md, « Garde-fous retenus », Connexion) ---------------------

/** Ce qu'il faut pour vérifier une connexion. L'empreinte reste vide tant que le compte n'est pas activé. */
export interface MembrePourConnexion {
  readonly id: number;
  readonly motDePasseHache: string | null;
  readonly bloqueJusquA: Date | null;
}

/** Le membre d'une adresse e-mail, sans tenir compte des majuscules ; `undefined` s'il n'existe pas. */
export async function lireMembrePourConnexion(db: pg.Pool, email: string): Promise<MembrePourConnexion | undefined> {
  const { rows } = await db.query<{ id: string; mot_de_passe_hache: string | null; bloque_jusqu_a: Date | null }>(
    'SELECT id, mot_de_passe_hache, bloque_jusqu_a FROM membres WHERE lower(email) = lower($1)',
    [email],
  );
  const ligne = rows[0];
  return ligne === undefined
    ? undefined
    : { id: Number(ligne.id), motDePasseHache: ligne.mot_de_passe_hache, bloqueJusquA: ligne.bloque_jusqu_a };
}

/** Fin du blocage : le compteur repart de zéro. Sans effet si le blocage court encore. */
export async function leverBlocageTermine(db: pg.Pool, id: number, instant: Date): Promise<void> {
  await db.query(
    `UPDATE membres SET echecs_connexion = 0, bloque_jusqu_a = NULL
      WHERE id = $1 AND bloque_jusqu_a IS NOT NULL AND bloque_jusqu_a <= $2`,
    [id, instant],
  );
}

/** Connexion réussie : le compteur d'échecs revient à zéro. */
export async function remettreAZeroEchecs(db: pg.Pool, id: number): Promise<void> {
  await db.query('UPDATE membres SET echecs_connexion = 0, bloque_jusqu_a = NULL WHERE id = $1', [id]);
}

/**
 * Compte un échec, en une seule requête : deux essais simultanés comptent bien pour deux.
 * Au seuil, le compte est bloqué jusqu'à `finBlocage`.
 * @returns vrai si le compte est désormais bloqué.
 */
export async function compterEchec(db: pg.Pool, id: number, seuil: number, finBlocage: Date): Promise<boolean> {
  const { rows } = await db.query<{ bloque_jusqu_a: Date | null }>(
    `UPDATE membres
        SET echecs_connexion = echecs_connexion + 1,
            bloque_jusqu_a = CASE WHEN echecs_connexion + 1 >= $2 THEN $3 ELSE bloque_jusqu_a END
      WHERE id = $1
      RETURNING bloque_jusqu_a`,
    [id, seuil, finBlocage],
  );
  return rows[0]?.bloque_jusqu_a != null;
}

// --- Sessions (SPEC.md, « Tables techniques ») -------------------------------------

/** Une session ouverte, avec la personne connectée et sa conversation en cours. */
export interface SessionLue {
  readonly id: number;
  readonly conversationId: string;
  readonly membre: { readonly id: number; readonly nom: string; readonly profil: Profil; readonly niveau: Niveau | null };
}

/** Ajoute une session. Seule l'empreinte du cookie est enregistrée, jamais le cookie lui-même. */
export async function ajouterSession(
  db: pg.Pool,
  session: { empreinte: string; membreId: number; conversationId: string; creeeA: Date; expireA: Date },
): Promise<void> {
  await db.query(
    `INSERT INTO sessions (empreinte, membre_id, conversation_id, creee_a, expire_a)
     VALUES ($1, $2, $3, $4, $5)`,
    [session.empreinte, session.membreId, session.conversationId, session.creeeA, session.expireA],
  );
}

/** La session d'une empreinte, si elle n'est ni fermée ni expirée à cet instant ; sinon `undefined`. */
export async function lireSessionValide(db: pg.Pool, empreinte: string, instant: Date): Promise<SessionLue | undefined> {
  const { rows } = await db.query<{
    id: string;
    conversation_id: string;
    membre_id: string;
    nom: string;
    profil: Profil;
    niveau: Niveau | null;
  }>(
    `SELECT s.id, s.conversation_id, m.id AS membre_id, m.nom, m.profil, m.niveau
       FROM sessions s
       JOIN membres m ON m.id = s.membre_id
      WHERE s.empreinte = $1 AND s.fermee_a IS NULL AND s.expire_a > $2`,
    [empreinte, instant],
  );
  const ligne = rows[0];
  if (ligne === undefined) {
    return undefined;
  }
  return {
    id: Number(ligne.id),
    conversationId: ligne.conversation_id,
    membre: { id: Number(ligne.membre_id), nom: ligne.nom, profil: ligne.profil, niveau: ligne.niveau },
  };
}

/** Ferme une session (déconnexion). La ligne reste : seule la date de fermeture est remplie. */
export async function fermerSession(db: pg.Pool, id: number, instant: Date): Promise<void> {
  await db.query('UPDATE sessions SET fermee_a = $2 WHERE id = $1 AND fermee_a IS NULL', [id, instant]);
}

/** Remplace la conversation en cours d'une session (bouton « Nouvelle conversation »). */
export async function changerConversation(db: pg.Pool, id: number, conversationId: string): Promise<void> {
  await db.query('UPDATE sessions SET conversation_id = $2 WHERE id = $1', [id, conversationId]);
}

// --- Journal : limites du chat et historique (SPEC.md, « Gestion des erreurs et limites d'exécution ») ---
// Le compte du back peut seulement lire et ajouter des lignes dans le journal.

/** Messages reçus d'un membre entre deux instants (le jour de Bruxelles en cours). */
export async function compterMessagesRecus(db: pg.Pool, membreId: number, debut: Date, fin: Date): Promise<number> {
  const { rows } = await db.query<{ nombre: number }>(
    `SELECT count(*)::int AS nombre
       FROM journal
      WHERE membre_id = $1 AND type_evenement = 'message_recu' AND horodatage >= $2 AND horodatage < $3`,
    [membreId, debut, fin],
  );
  return rows[0]?.nombre ?? 0;
}

/** Coût total, en dollars, des appels au modèle d'une conversation. */
export async function coutDeLaConversation(db: pg.Pool, conversationId: string): Promise<number> {
  const { rows } = await db.query<{ total: number }>(
    `SELECT coalesce(sum(cout_dollars), 0)::float8 AS total FROM journal WHERE conversation_id = $1`,
    [conversationId],
  );
  return rows[0]?.total ?? 0;
}

/** Coût total, en dollars, des conversations des membres entre deux instants. Le responsable n'y entre pas. */
export async function coutDesMembres(db: pg.Pool, debut: Date, fin: Date): Promise<number> {
  const { rows } = await db.query<{ total: number }>(
    `SELECT coalesce(sum(j.cout_dollars), 0)::float8 AS total
       FROM journal j
       JOIN membres m ON m.id = j.membre_id
      WHERE m.profil = 'membre' AND j.horodatage >= $1 AND j.horodatage < $2`,
    [debut, fin],
  );
  return rows[0]?.total ?? 0;
}

/** Ce que les appels au modèle d'un jour ont consommé (page « Coûts »). Le jour est au format AAAA-MM-JJ. */
export interface ConsommationLue {
  readonly jour: string;
  readonly appels: number;
  readonly tokensEntree: number;
  readonly tokensSortie: number;
  readonly coutDollars: number;
}

/**
 * Appels au modèle entre deux instants, additionnés jour par jour dans le fuseau donné (page « Coûts »).
 * Toutes les conversations comptent, celles du responsable comprises. Un jour sans appel n'a pas de ligne.
 *
 * `AT TIME ZONE` donne l'heure locale de chaque ligne : un appel à 23 h 30 à Bruxelles reste dans son jour,
 * même s'il est déjà le lendemain en UTC.
 */
export async function consommationParJour(db: pg.Pool, debut: Date, fin: Date, fuseau: string): Promise<ConsommationLue[]> {
  const { rows } = await db.query<ConsommationLue>(
    `SELECT to_char(horodatage AT TIME ZONE $3, 'YYYY-MM-DD') AS jour,
            count(*)::int AS appels,
            coalesce(sum(tokens_entree), 0)::int AS "tokensEntree",
            coalesce(sum(tokens_sortie), 0)::int AS "tokensSortie",
            coalesce(sum(cout_dollars), 0)::float8 AS "coutDollars"
       FROM journal
      WHERE type_evenement = 'appel_modele' AND horodatage >= $1 AND horodatage < $2
      GROUP BY jour
      ORDER BY jour`,
    [debut, fin, fuseau],
  );
  return rows;
}

// --- Actions en attente (SPEC.md, « Tables techniques » et « Validation humaine ») ---
// Jamais supprimées : seul le statut change. L'index unique de la base garantit une seule action
// en attente par conversation.

/** Statuts d'une action en attente, tels que la table les accepte. */
export type StatutAction = 'en_attente' | 'confirmee' | 'abandonnee' | 'remplacee' | 'refusee' | 'expiree';

/** Une action en attente, telle que la base la garde. */
export interface ActionLue {
  readonly id: string;
  readonly membreId: number;
  readonly conversationId: string;
  readonly outil: string;
  readonly parametres: Record<string, unknown>;
  readonly empreinte: string;
  readonly expireA: Date;
  readonly statut: StatutAction;
}

/**
 * Ferme l'action en attente d'une conversation, s'il y en a une, avant d'en ajouter une nouvelle :
 * « remplacée », ou « expirée » si son délai était déjà passé.
 */
export async function fermerActionDeLaConversation(client: pg.PoolClient, conversationId: string, instant: Date): Promise<void> {
  await client.query(
    `UPDATE actions_en_attente
        SET statut = CASE WHEN expire_a <= $2 THEN 'expiree' ELSE 'remplacee' END
      WHERE conversation_id = $1 AND statut = 'en_attente'`,
    [conversationId, instant],
  );
}

/** Ajoute une action en attente. */
export async function ajouterAction(
  client: pg.PoolClient,
  action: Omit<ActionLue, 'statut'> & { readonly creeeA: Date },
): Promise<void> {
  await client.query(
    `INSERT INTO actions_en_attente (id, membre_id, conversation_id, outil, parametres, empreinte, creee_a, expire_a)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      action.id,
      action.membreId,
      action.conversationId,
      action.outil,
      JSON.stringify(action.parametres),
      action.empreinte,
      action.creeeA,
      action.expireA,
    ],
  );
}

/** Une action en attente par son identifiant ; `undefined` si elle n'existe pas. */
export async function lireAction(db: pg.Pool, id: string): Promise<ActionLue | undefined> {
  const { rows } = await db.query<{
    id: string;
    membre_id: string;
    conversation_id: string;
    outil: string;
    parametres: Record<string, unknown>;
    empreinte: string;
    expire_a: Date;
    statut: StatutAction;
  }>('SELECT id, membre_id, conversation_id, outil, parametres, empreinte, expire_a, statut FROM actions_en_attente WHERE id = $1', [id]);
  const ligne = rows[0];
  return ligne === undefined
    ? undefined
    : {
        id: ligne.id,
        membreId: Number(ligne.membre_id),
        conversationId: ligne.conversation_id,
        outil: ligne.outil,
        parametres: ligne.parametres,
        empreinte: ligne.empreinte,
        expireA: ligne.expire_a,
        statut: ligne.statut,
      };
}

/**
 * Fait passer une action d'un statut à un autre, seulement si elle a encore le statut attendu.
 * Une seule requête : de deux clics simultanés, un seul peut réussir.
 * @returns true si le statut a changé.
 */
export async function changerStatutAction(db: pg.Pool, id: string, de: StatutAction, vers: StatutAction): Promise<boolean> {
  const { rowCount } = await db.query('UPDATE actions_en_attente SET statut = $3 WHERE id = $1 AND statut = $2', [id, de, vers]);
  return rowCount === 1;
}

/** Une ligne du journal qui sert à reconstruire la conversation. */
export interface LigneDeConversation {
  readonly type: 'message_recu' | 'reponse_bot' | 'appel_outil';
  readonly contenu: unknown;
}

/**
 * Messages reçus, réponses du bot et appels d'outils d'une conversation, dans l'ordre d'écriture.
 * L'ordre suit l'identifiant de la ligne : avec une horloge figée, plusieurs lignes ont le même horodatage.
 */
export async function lireConversation(db: pg.Pool, conversationId: string): Promise<LigneDeConversation[]> {
  const { rows } = await db.query<{ type_evenement: LigneDeConversation['type']; contenu: unknown }>(
    `SELECT type_evenement, contenu
       FROM journal
      WHERE conversation_id = $1 AND type_evenement IN ('message_recu', 'reponse_bot', 'appel_outil')
      ORDER BY id`,
    [conversationId],
  );
  return rows.map((ligne) => ({ type: ligne.type_evenement, contenu: ligne.contenu }));
}
