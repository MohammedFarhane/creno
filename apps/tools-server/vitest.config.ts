/**
 * Configuration des tests du serveur d'outils.
 * Les tests utilisent toujours la base de test creno_test, jamais une autre : les variables DB_* sont imposées ici,
 * après lecture des mots de passe dans le .env de la racine. Sur le poste, la base est sur 127.0.0.1:55432 ;
 * dans le conteneur « tests » (profil « test » de docker-compose.yml), sur postgres-test:5432, par le réseau des tests.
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
    // Le test de l'appel réel à Open-Meteo a sa propre commande (npm run test:meteo-reelle).
    // Le test de la configuration Docker appelle la commande « docker » : il tourne seulement sur le poste.
    exclude: ['tests/manuel/**', ...(dansDocker ? ['tests/security/docker.test.ts'] : [])],
    // Démarre la base de test et la remet à zéro une fois, avant la série de tests.
    globalSetup: ['./tests/preparation-globale.ts'],
    // Les fichiers de test partagent la même base : on les lance l'un après l'autre.
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 15_000,
  },
});
