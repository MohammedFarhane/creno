/**
 * Le vrai serveur d'outils, lancé dans les tests du back sur un port libre, avec la base de test
 * et une météo simulée. Le back lui parle comme en production : client MCP et jeton signé.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { creerApplication as creerServeurOutils } from '../../tools-server/src/server.js';
import { ouvrirDependances } from '../../tools-server/tests/donnees-de-test.js';
import { JEUX_METEO, sourceMeteoSimulee } from '../../tools-server/tests/fixtures/meteo.js';

/** Secret propre aux tests du back : le vrai secret de .env n'est jamais nécessaire ici. */
export const SECRET_TEST = 'secret-des-tests-du-back-0123456789-abcdef';

export interface ServeurOutilsDeTest {
  readonly url: URL;
  fermer(): Promise<void>;
}

/** Un port libre du poste, aussitôt relâché : pour simuler un serveur d'outils pas encore démarré. */
export async function portLibre(): Promise<number> {
  const serveur = createServer();
  await new Promise<void>((resolve) => serveur.listen(0, '127.0.0.1', resolve));
  const port = (serveur.address() as AddressInfo).port;
  await new Promise((resolve) => serveur.close(resolve));
  return port;
}

/**
 * Démarre le serveur d'outils. Les données doivent déjà être en base.
 * @param port port d'écoute ; 0 (par défaut) en choisit un libre.
 */
export async function demarrerServeurOutils(port = 0): Promise<ServeurOutilsDeTest> {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
  const application = creerServeurOutils({ dependances, secret: SECRET_TEST, hote: '127.0.0.1' });
  const serveur = await new Promise<Server>((resolve) => {
    const s = application.listen(port, '127.0.0.1', () => resolve(s));
  });
  return {
    url: new URL(`http://127.0.0.1:${(serveur.address() as AddressInfo).port}/mcp`),
    async fermer() {
      await new Promise((resolve) => serveur.close(resolve));
      await fermer();
    },
  };
}
