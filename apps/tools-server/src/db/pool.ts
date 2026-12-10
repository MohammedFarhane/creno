/**
 * Connexion du serveur d'outils à PostgreSQL, avec le compte creno_tools : ni suppression,
 * ni accès aux mots de passe (SPEC.md, « Garde-fous retenus », Deux comptes PostgreSQL).
 */
import pg from 'pg';

/** Ce qui sait exécuter une requête : le groupe de connexions, ou une connexion dans une transaction. */
export type Executeur = pg.Pool | pg.PoolClient;

/** Paramètres de connexion, lus dans l'environnement par `lireEnvServeur`. */
export interface ConfigBase {
  readonly hote: string;
  readonly port: number;
  readonly base: string;
  readonly motDePasse: string;
}

/** Ouvre le groupe de connexions du compte creno_tools. */
export function creerPoolOutils(config: ConfigBase): pg.Pool {
  const pool = new pg.Pool({
    host: config.hote,
    port: config.port,
    database: config.base,
    user: 'creno_tools',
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
 * Exécute `travail` dans une transaction : tout est gardé, ou rien.
 * Les verrous pris pendant le travail sont relâchés à la fin de la transaction.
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
