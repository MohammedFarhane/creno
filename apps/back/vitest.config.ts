/**
 * Configuration des tests du back.
 * Ils utilisent la même base de test que le serveur d'outils (creno_test), jamais une autre : les variables DB_*
 * sont imposées ici, après lecture des mots de passe dans le .env de la racine. Sur le poste, la base est sur
 * 127.0.0.1:55432 ; dans le conteneur « tests » (profil « test » de docker-compose.yml), sur postgres-test:5432.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const fichierEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(fichierEnv)) {
  process.loadEnvFile(fichierEnv);
}
const dansDocker = process.env.CRENO_TESTS_DANS_DOCKER === '1';
process.env.DB_HOST = dansDocker ? 'postgres-test' : '127.0.0.1';
process.env.DB_PORT = dansDocker ? '5432' : '55432';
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
