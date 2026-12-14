/**
 * Préparation lancée une fois avant tous les tests du serveur d'outils :
 * démarre les conteneurs de la base de test et du Mailpit de test (s'ils ne tournent pas déjà), puis remet la base à zéro.
 * Sur le poste, Docker Desktop doit être lancé. Dans le conteneur « tests », il n'y a pas de commande docker :
 * Docker Compose a déjà attendu que la base et Mailpit soient prêts (depends_on).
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
    execFileSync('docker', ['compose', '--profile', 'test', 'up', '--detach', '--wait', 'postgres-test', 'mailpit-test'], {
      cwd: RACINE_DU_DEPOT,
      stdio: 'pipe',
    });
  } catch (erreur) {
    const detail = erreur instanceof Error ? erreur.message : String(erreur);
    throw new Error(
      `Impossible de démarrer la base de test et Mailpit. Docker Desktop est-il lancé ? Détail : ${detail}`,
    );
  }
  await remettreAZero();
}
