/**
 * Test de sécurité : une connexion coupée par la base ne fait ni tomber le serveur, ni afficher le mot de passe.
 * Sans gestionnaire d'erreur, pg remonte une erreur qui porte l'objet de connexion entier, mot de passe compris
 * (CLAUDE.md, « Règles à ne jamais enfreindre », n° 8 : aucun secret dans le journal ni la console).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lireEnvMigration } from '../../src/config/env.js';
import { creerPoolOutils } from '../../src/db/pool.js';
import { ouvrirPool } from '../base-de-test.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('connexion perdue', () => {
  it('le serveur d’outils affiche seulement le message, puis se reconnecte', async () => {
    const env = lireEnvMigration();
    const affichage = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const pool = creerPoolOutils({ hote: env.DB_HOST, port: env.DB_PORT, base: env.DB_NAME, motDePasse: env.DB_TOOLS_PASSWORD });
    try {
      // Une connexion ouverte puis laissée au repos dans le groupe.
      await pool.query('SELECT 1');

      // La base coupe toutes les connexions du compte creno_tools, comme lors d'un redémarrage.
      const admin = ouvrirPool('admin');
      try {
        await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = 'creno_tools'");
      } finally {
        await admin.end();
      }

      await vi.waitFor(() => expect(affichage).toHaveBeenCalled(), { timeout: 5_000 });
      const texte = affichage.mock.calls.flat().map(String).join(' ');
      expect(texte).toContain('Connexion à la base perdue');
      expect(texte).not.toContain(env.DB_TOOLS_PASSWORD);

      // Le groupe ouvre une nouvelle connexion à la demande suivante.
      expect((await pool.query<{ un: number }>('SELECT 1 AS un')).rows).toEqual([{ un: 1 }]);
    } finally {
      await pool.end();
    }
  });
});
