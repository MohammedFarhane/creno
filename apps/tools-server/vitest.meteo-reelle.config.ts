/**
 * Configuration du test de l'appel réel à Open-Meteo (dossier tests/manuel).
 * À part de `npm test` : il demande Internet et ne doit pas bloquer les autres tests.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/manuel/**/*.test.ts'],
    testTimeout: 30_000,
  },
});
