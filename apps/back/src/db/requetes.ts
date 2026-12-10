/**
 * Requêtes écrites à l'avance du back sur la table des membres. Toutes sont paramétrées ($1, $2…).
 * Pour l'instant : ce qu'il faut au script des comptes de démonstration.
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
