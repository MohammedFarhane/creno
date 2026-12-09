/**
 * Configuration des tests du serveur d'outils.
 * Les tests utilisent toujours la base de test (127.0.0.1:55432, base creno_test), jamais une autre :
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
    // Le test de l'appel réel à Open-Meteo a sa propre commande (npm run test:meteo-reelle).
    exclude: ['tests/manuel/**'],
    // Démarre la base de test et la remet à zéro une fois, avant la série de tests.
    globalSetup: ['./tests/preparation-globale.ts'],
    // Les fichiers de test partagent la même base : on les lance l'un après l'autre.
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 15_000,
  },
});
