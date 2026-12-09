/**
 * Tests du programme de migration, sur une base de test à part (creno_migrations_test)
 * et avec des fichiers SQL écrits pour l'occasion dans un dossier temporaire.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configConnexion, recreerBaseVide, verifierNomDeBaseDeTest } from '../tests/base-de-test.js';
import { appliquerMigrations, DOSSIER_MIGRATIONS } from './migrate.js';

const BASE = 'creno_migrations_test';
let dossier: string;
let client: pg.Client;

async function ecrireMigration(nom: string, sql: string): Promise<void> {
  await writeFile(join(dossier, nom), sql, 'utf8');
}

async function tablesExistantes(): Promise<string[]> {
  const { rows } = await client.query<{ table_name: string }>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
  );
  return rows.map((ligne) => ligne.table_name);
}

beforeEach(async () => {
  await recreerBaseVide(BASE);
  dossier = await mkdtemp(join(tmpdir(), 'creno-migrations-'));
  client = new pg.Client(configConnexion('admin', BASE));
  await client.connect();
});

afterEach(async () => {
  await client.end();
  await rm(dossier, { recursive: true, force: true });
});

afterAll(async () => {
  await recreerBaseVide(BASE);
});

describe('appliquerMigrations', () => {
  it('applique les fichiers dans l’ordre de leur nom et les note', async () => {
    await ecrireMigration('002_b.sql', 'CREATE TABLE b (a_id int REFERENCES a (id));');
    await ecrireMigration('001_a.sql', 'CREATE TABLE a (id int PRIMARY KEY);');

    expect(await appliquerMigrations(client, dossier)).toEqual(['001_a.sql', '002_b.sql']);
    expect(await tablesExistantes()).toEqual(['a', 'b', 'migrations_appliquees']);
  });

  it('ne rejoue jamais un fichier déjà appliqué', async () => {
    await ecrireMigration('001_a.sql', 'CREATE TABLE a (id int PRIMARY KEY);');
    await appliquerMigrations(client, dossier);
    await ecrireMigration('002_b.sql', 'CREATE TABLE b (id int);');

    expect(await appliquerMigrations(client, dossier)).toEqual(['002_b.sql']);
    expect(await appliquerMigrations(client, dossier)).toEqual([]);
  });

  it('annule tout le fichier en échec et n’applique pas les suivants', async () => {
    await ecrireMigration('001_a.sql', 'CREATE TABLE a (id int);');
    await ecrireMigration('002_casse.sql', 'CREATE TABLE debut (id int); CREATE TABLEAU faute;');
    await ecrireMigration('003_c.sql', 'CREATE TABLE c (id int);');

    await expect(appliquerMigrations(client, dossier)).rejects.toThrow('Migration 002_casse.sql échouée');
    expect(await tablesExistantes()).toEqual(['a', 'migrations_appliquees']);
    const { rows } = await client.query('SELECT nom FROM migrations_appliquees');
    expect(rows).toEqual([{ nom: '001_a.sql' }]);
  });

  it('applique les vraies migrations du dépôt, puis ne fait plus rien à la relance', async () => {
    // Les comptes creno_back et creno_tools existent déjà (base creno_test) : la migration 002 doit le supporter.
    const premieres = await appliquerMigrations(client, DOSSIER_MIGRATIONS);
    expect(premieres).toEqual(['001_tables.sql', '002_comptes_et_droits.sql', '003_lieux.sql']);
    expect(await appliquerMigrations(client, DOSSIER_MIGRATIONS)).toEqual([]);
  });

  it('ignore les fichiers qui ne sont pas des migrations', async () => {
    await ecrireMigration('README.md', 'pas du SQL');
    await ecrireMigration('brouillon.sql', 'CREATE TABLE brouillon (id int);');
    await ecrireMigration('001_a.sql', 'CREATE TABLE a (id int);');

    expect(await appliquerMigrations(client, dossier)).toEqual(['001_a.sql']);
  });
});

describe('garde-fou de remise à zéro', () => {
  it('refuse une base qui n’est pas une base de test', () => {
    expect(() => verifierNomDeBaseDeTest('creno')).toThrow('Remise à zéro refusée');
    expect(() => verifierNomDeBaseDeTest('postgres')).toThrow('Remise à zéro refusée');
    expect(() => verifierNomDeBaseDeTest('creno_test; DROP DATABASE creno')).toThrow();
    expect(() => verifierNomDeBaseDeTest('creno_test')).not.toThrow();
  });
});
