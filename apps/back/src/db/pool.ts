/**
 * Connexion du back à PostgreSQL, avec le compte creno_back : membres, sessions et actions en attente.
 * Ce compte n'a aucun accès aux créneaux ni aux réservations (SPEC.md, « Garde-fous retenus »).
 */
import pg from 'pg';

/** Paramètres de connexion, lus dans l'environnement. */
export interface ConfigBase {
  readonly hote: string;
  readonly port: number;
  readonly base: string;
  readonly motDePasse: string;
}

/** Ouvre un groupe de connexions avec le compte creno_back. */
export function creerPoolBack(config: ConfigBase): pg.Pool {
  const pool = new pg.Pool({
    host: config.hote,
    port: config.port,
    database: config.base,
    user: 'creno_back',
    password: config.motDePasse,
    max: 10,
  });
  // Une connexion au repos peut tomber (base redémarrée, base de test recréée). Sans ce gestionnaire,
  // Node.js arrête le processus et affiche l'objet de connexion entier, mot de passe compris.
  // On n'affiche que le message ; le groupe remplace la connexion perdue à la demande suivante.
  pool.on('error', (erreur) => {
    console.error(`Connexion à la base perdue : ${erreur.message}`);
  });
  return pool;
}

/**
 * Exécute un travail dans une transaction : tout est gardé, ou rien.
 * En cas d'erreur, la transaction est annulée et l'erreur remonte.
 */
export async function dansUneTransaction<T>(pool: pg.Pool, travail: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultat = await travail(client);
    await client.query('COMMIT');
    return resultat;
  } catch (erreur) {
    await client.query('ROLLBACK');
    throw erreur;
  } finally {
    client.release();
  }
}
