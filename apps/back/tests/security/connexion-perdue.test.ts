/**
 * Test de sécurité : une connexion du back coupée par la base n'affiche jamais le mot de passe.
 * Même protection que pour le serveur d'outils (SPEC.md, « Règles à ne jamais enfreindre », n° 8).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lireEnvMigration } from '../../../tools-server/src/config/env.js';
import { ouvrirPool } from '../../../tools-server/tests/base-de-test.js';
import { creerPoolBack } from '../../src/db/pool.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('connexion perdue', () => {
  it('le back affiche seulement le message, puis se reconnecte', async () => {
    const env = lireEnvMigration();
    const affichage = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const pool = creerPoolBack({ hote: env.DB_HOST, port: env.DB_PORT, base: env.DB_NAME, motDePasse: env.DB_BACK_PASSWORD });
    try {
      await pool.query('SELECT 1');
      const admin = ouvrirPool('admin');
      try {
        await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = 'creno_back'");
      } finally {
        await admin.end();
      }

      await vi.waitFor(() => expect(affichage).toHaveBeenCalled(), { timeout: 5_000 });
      const texte = affichage.mock.calls.flat().map(String).join(' ');
      expect(texte).toContain('Connexion à la base perdue');
      expect(texte).not.toContain(env.DB_BACK_PASSWORD);
      expect((await pool.query<{ un: number }>('SELECT 1 AS un')).rows).toEqual([{ un: 1 }]);
    } finally {
      await pool.end();
    }
  });
});
