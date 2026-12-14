/**
 * Configuration des tests du back.
 * Ils utilisent la même base de test (creno_test) et le même Mailpit de test que le serveur d'outils, jamais d'autres :
 * les variables DB_* et SMTP_* sont imposées ici, après lecture des mots de passe dans le .env de la racine.
 * Sur le poste : 127.0.0.1:55432 pour la base, 51025 et 58025 pour Mailpit. Dans le conteneur « tests »
 * (profil « test » de docker-compose.yml) : postgres-test et mailpit-test.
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
// E-mails des tests : toujours le Mailpit de test, jamais celui de l'application. Son API sert à les relire.
process.env.SMTP_HOST = dansDocker ? 'mailpit-test' : '127.0.0.1';
process.env.SMTP_PORT = dansDocker ? '1025' : '51025';
process.env.MAILPIT_API_TEST = dansDocker ? 'http://mailpit-test:8025' : 'http://127.0.0.1:58025';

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
