/**
 * Préparation lancée une fois avant tous les tests du serveur d'outils :
 * démarre le conteneur de la base de test (s'il ne tourne pas déjà), puis remet la base à zéro.
 * Sur le poste, Docker Desktop doit être lancé. Dans le conteneur « tests », il n'y a pas de commande docker :
 * Docker Compose a déjà attendu que la base de test soit prête (depends_on).
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { remettreAZero } from './base-de-test.js';

const RACINE_DU_DEPOT = fileURLToPath(new URL('../../../', import.meta.url));

export default async function preparationGlobale(): Promise<void> {
  if (process.env.CRENO_TESTS_DANS_DOCKER === '1') {
    await remettreAZero();
    return;
  }
  try {
    execFileSync('docker', ['compose', '--profile', 'test', 'up', '--detach', '--wait', 'postgres-test'], {
      cwd: RACINE_DU_DEPOT,
      stdio: 'pipe',
    });
  } catch (erreur) {
    const detail = erreur instanceof Error ? erreur.message : String(erreur);
    throw new Error(
      `Impossible de démarrer la base de test. Docker Desktop est-il lancé ? Détail : ${detail}`,
    );
  }
  await remettreAZero();
}
