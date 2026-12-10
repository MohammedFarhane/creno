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
