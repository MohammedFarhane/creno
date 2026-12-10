/**
 * Configuration des tests du back.
 * Ils utilisent la même base de test que le serveur d'outils (127.0.0.1:55432, base creno_test), jamais une autre :
 * les variables DB_* sont imposées ici, après lecture des mots de passe dans le .env de la racine.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const fichierEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(fichierEnv)) {
  process.loadEnvFile(fichierEnv);
}
process.env.DB_HOST = '127.0.0.1';
process.env.DB_PORT = '55432';
process.env.DB_NAME = 'creno_test';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    // Même préparation que le serveur d'outils : démarre la base de test et la remet à zéro.
    globalSetup: ['../tools-server/tests/preparation-globale.ts'],
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 15_000,
  },
});
