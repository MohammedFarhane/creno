/**
 * Outils des tests pour la base de test : connexions avec chacun des trois comptes,
 * et remise à zéro complète (suppression puis recréation de la base, migrations, mots de passe).
 * Garde-fou : seule une base dont le nom finit par « _test » peut être remise à zéro.
 */
import pg from 'pg';
import { lireEnvMigration } from '../src/config/env.js';
import { appliquerMigrations, reglerComptes } from '../src/migrate.js';

/** Les trois comptes : l'administrateur (migrations) et les deux comptes de l'application. */
export type Compte = 'admin' | 'back' | 'tools';

/** Paramètres de connexion à une base, avec le compte demandé. */
export function configConnexion(compte: Compte, base?: string): pg.ClientConfig {
  const env = lireEnvMigration();
  const identifiants = {
    admin: { user: env.POSTGRES_USER, password: env.POSTGRES_PASSWORD },
    back: { user: 'creno_back', password: env.DB_BACK_PASSWORD },
    tools: { user: 'creno_tools', password: env.DB_TOOLS_PASSWORD },
  }[compte];
  return { host: env.DB_HOST, port: env.DB_PORT, database: base ?? env.DB_NAME, ...identifiants };
}

/**
 * Ouvre un groupe de connexions avec le compte demandé. À fermer avec `end()` après les tests.
 * Une connexion coupée par une remise à zéro n'affiche que son message, jamais l'objet de connexion
 * (il contient le mot de passe).
 */
export function ouvrirPool(compte: Compte, base?: string): pg.Pool {
  const pool = new pg.Pool({ ...configConnexion(compte, base), max: 2 });
  pool.on('error', (erreur) => {
    console.error(`Connexion de test perdue : ${erreur.message}`);
  });
  return pool;
}

/** Refuse tout nom de base qui n'est pas une base de test. */
export function verifierNomDeBaseDeTest(base: string): void {
  if (!/^[a-z0-9_]+_test$/.test(base)) {
    throw new Error(`Remise à zéro refusée : « ${base} » n'est pas une base de test.`);
  }
}

/**
 * Supprime puis recrée une base de test vide. Réservé aux tests.
 * @throws Error si le nom ne finit pas par « _test ».
 */
export async function recreerBaseVide(base: string): Promise<void> {
  verifierNomDeBaseDeTest(base);
  const admin = new pg.Client(configConnexion('admin', 'postgres'));
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(base)} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(base)}`);
  } finally {
    await admin.end();
  }
}

/**
 * Remet la base de test à zéro : base vide, toutes les migrations, comptes réglés (droits et mots de passe).
 * SPEC.md, « Conditions de test » : base de test séparée, remise à zéro avant chaque série.
 */
export async function remettreAZero(base: string = lireEnvMigration().DB_NAME): Promise<void> {
  await recreerBaseVide(base);
  const env = lireEnvMigration();
  const admin = new pg.Client(configConnexion('admin', base));
  await admin.connect();
  try {
    await appliquerMigrations(admin);
    await reglerComptes(admin, {
      creno_back: env.DB_BACK_PASSWORD,
      creno_tools: env.DB_TOOLS_PASSWORD,
    });
  } finally {
    await admin.end();
  }
}
