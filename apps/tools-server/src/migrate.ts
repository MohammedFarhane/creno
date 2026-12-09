/**
 * Entrée 3 du serveur d'outils : applique les migrations de la base, règle les deux comptes de
 * l'application (droits limités, mots de passe), puis s'arrête. Lancée par le conteneur éphémère « migrations »,
 * avant le back et le serveur d'outils. SPEC.md, « Conteneurs Docker » et « Docker ».
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { maintenant } from '@creno/server-kit';
import { lireEnvMigration } from './config/env.js';

/** Dossier des fichiers SQL, à la racine du dépôt (même profondeur depuis src/ et depuis dist/). */
export const DOSSIER_MIGRATIONS = fileURLToPath(new URL('../../../database/migrations/', import.meta.url));

/** Forme attendue d'un nom de migration : trois chiffres, un tiret bas, un nom, « .sql ». */
const NOM_DE_MIGRATION = /^\d{3}_[a-z0-9_-]+\.sql$/;

/** Les deux comptes de l'application, créés par la migration 002. */
export const COMPTES_APPLICATION = ['creno_back', 'creno_tools'] as const;
export type CompteApplication = (typeof COMPTES_APPLICATION)[number];

const CREER_TABLE_DE_SUIVI = `
  CREATE TABLE IF NOT EXISTS migrations_appliquees (
    nom         text PRIMARY KEY,
    appliquee_a timestamptz NOT NULL
  )`;

/**
 * Applique, dans l'ordre de leur nom, les fichiers SQL qui ne figurent pas encore dans la table
 * `migrations_appliquees`.
 *
 * Chaque fichier passe dans une transaction : s'il échoue, rien de ce fichier n'est gardé et
 * les fichiers suivants ne sont pas appliqués. Relancer le programme ne rejoue jamais un fichier déjà appliqué.
 *
 * @param client connexion avec le compte administrateur de PostgreSQL.
 * @param dossier dossier des fichiers SQL (celui du dépôt par défaut ; les tests en donnent un autre).
 * @returns les noms des fichiers appliqués lors de cet appel.
 * @throws Error qui nomme le fichier en échec.
 */
export async function appliquerMigrations(
  client: pg.ClientBase,
  dossier: string = DOSSIER_MIGRATIONS,
): Promise<string[]> {
  await client.query(CREER_TABLE_DE_SUIVI);
  const fichiers = (await readdir(dossier)).filter((nom) => NOM_DE_MIGRATION.test(nom)).sort();
  const { rows } = await client.query<{ nom: string }>('SELECT nom FROM migrations_appliquees');
  const dejaAppliquees = new Set(rows.map((ligne) => ligne.nom));

  const appliquees: string[] = [];
  for (const fichier of fichiers) {
    if (dejaAppliquees.has(fichier)) {
      continue;
    }
    const sql = await readFile(join(dossier, fichier), 'utf8');
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO migrations_appliquees (nom, appliquee_a) VALUES ($1, $2)', [
        fichier,
        maintenant(),
      ]);
      await client.query('COMMIT');
    } catch (erreur) {
      await client.query('ROLLBACK');
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      throw new Error(`Migration ${fichier} échouée : ${message}`, { cause: erreur });
    }
    appliquees.push(fichier);
  }
  return appliquees;
}

/**
 * Règle les deux comptes de l'application : attributs limités et mot de passe lu dans `.env`.
 *
 * Appelée à chaque démarrage, pour deux raisons :
 * - changer un mot de passe dans `.env` suffit, aucun fichier SQL ne contient de mot de passe ;
 * - les comptes existent au niveau du serveur PostgreSQL, pas d'une base : un droit qu'on leur
 *   aurait ajouté à la main (création de base, administration) est retiré au démarrage suivant.
 *
 * La commande ALTER ROLE ne prend pas de paramètre : le mot de passe y est donc échappé avec la
 * fonction prévue par la bibliothèque `pg`.
 *
 * @param client connexion avec le compte administrateur de PostgreSQL.
 * @param motsDePasse mot de passe de chaque compte.
 */
export async function reglerComptes(
  client: pg.ClientBase,
  motsDePasse: Record<CompteApplication, string>,
): Promise<void> {
  for (const compte of COMPTES_APPLICATION) {
    await client.query(
      `ALTER ROLE ${pg.escapeIdentifier(compte)}
         WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS
         PASSWORD ${pg.escapeLiteral(motsDePasse[compte])}`,
    );
  }
}

/** Programme lancé par le conteneur de migrations. Il n'affiche jamais de mot de passe. */
async function main(): Promise<void> {
  const env = lireEnvMigration();
  const client = new pg.Client({
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.POSTGRES_USER,
    password: env.POSTGRES_PASSWORD,
  });
  await client.connect();
  try {
    const appliquees = await appliquerMigrations(client);
    console.log(
      appliquees.length > 0
        ? `Migrations appliquées : ${appliquees.join(', ')}.`
        : 'Base à jour : aucune migration à appliquer.',
    );
    await reglerComptes(client, {
      creno_back: env.DB_BACK_PASSWORD,
      creno_tools: env.DB_TOOLS_PASSWORD,
    });
    console.log('Comptes creno_back et creno_tools réglés (droits limités, mots de passe de .env).');
  } finally {
    await client.end();
  }
}

// Lancé directement (node dist/migrate.js) : on exécute le programme. Importé (tests) : on ne fait rien.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((erreur: unknown) => {
    console.error(`Échec des migrations : ${erreur instanceof Error ? erreur.message : String(erreur)}`);
    process.exitCode = 1;
  });
}
