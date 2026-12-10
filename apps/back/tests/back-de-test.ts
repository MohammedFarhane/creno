/**
 * Outils des tests du back : l'application lancée sur un port libre avec la base de test (compte creno_back),
 * les comptes de démonstration, et une petite fonction pour envoyer des requêtes comme le ferait le front.
 */
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { creerJournal } from '@creno/server-kit';
import { ouvrirPool, remettreAZero } from '../../tools-server/tests/base-de-test.js';
import type { Modele } from '../src/agent/client.js';
import { creerApplication } from '../src/app.js';
import { ajouterComptesDemo } from '../src/demo/comptes-demo.js';
import type { ClientOutils } from '../src/tools-client/client-outils.js';

/** Adresse du front, seule origine permise dans les tests. */
export const ORIGINE_FRONT = 'http://localhost:8080';

/** Mot de passe des comptes de démonstration dans les tests (jamais celui de .env). */
export const MOT_DE_PASSE_TEST = 'mot-de-passe-des-tests';

export const LEA = 'lea.martin@verticalsquad.example';
export const CLAIRE = 'claire.dumont@verticalsquad.example';

export interface BackDeTest {
  /** Envoie une requête ; par défaut avec l'origine du front et en JSON. */
  requete(
    chemin: string,
    options?: { methode?: string; corps?: unknown; corpsBrut?: string; cookie?: string; origine?: string | null },
  ): Promise<Response>;
  fermer(): Promise<void>;
}

/** Modèle des tests qui ne passent pas par le chat : tout appel est une erreur du test. */
export const MODELE_INTERDIT: Modele = {
  envoyer: () => Promise.reject(new Error('Ce test ne doit pas appeler le modèle.')),
};

/** Serveur d'outils des tests qui ne passent pas par le chat : tout appel est une erreur du test. */
export const OUTILS_INTERDITS: ClientOutils = {
  appeler: () => Promise.reject(new Error('Ce test ne doit pas appeler le serveur d’outils.')),
  fermer: () => Promise.resolve(),
};

/** Remet la base de test à zéro, ajoute les comptes de démonstration, puis lance le back sur un port libre. */
export async function demarrerBack(): Promise<BackDeTest> {
  await remettreAZero();
  const db = ouvrirPool('back');
  await ajouterComptesDemo(db, MOT_DE_PASSE_TEST);
  const application = creerApplication({
    db,
    journal: creerJournal(db, []),
    originesPermises: [ORIGINE_FRONT],
    modele: MODELE_INTERDIT,
    outils: OUTILS_INTERDITS,
    secretEmpreinte: 'cle-des-empreintes-des-tests-de-connexion',
  });
  const serveur = await new Promise<Server>((resolve) => {
    const s = application.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;

  return {
    requete(chemin, options = {}) {
      const entetes: Record<string, string> = {};
      const origine = options.origine === undefined ? ORIGINE_FRONT : options.origine;
      if (origine !== null) entetes.origin = origine;
      if (options.cookie !== undefined) entetes.cookie = options.cookie;
      const corps = options.corpsBrut ?? (options.corps === undefined ? undefined : JSON.stringify(options.corps));
      if (corps !== undefined) entetes['content-type'] = 'application/json';
      return fetch(`${base}${chemin}`, {
        method: options.methode ?? (corps === undefined ? 'GET' : 'POST'),
        headers: entetes,
        body: corps,
      });
    },
    async fermer() {
      await new Promise((resolve) => serveur.close(resolve));
      await db.end();
    },
  };
}

/** Le cookie de session posé par une réponse, au format de l'en-tête `Cookie` (« nom=valeur »). */
export function cookieDe(reponse: Response): string {
  const entete = reponse.headers.getSetCookie().find((ligne) => ligne.startsWith('creno_session='));
  if (entete === undefined) {
    throw new Error('Aucun cookie de session dans la réponse.');
  }
  return entete.split(';')[0] as string;
}

/** Requête de lecture avec le compte administrateur, pour vérifier ce qui est réellement écrit. */
export async function lireEnBase<T extends Record<string, unknown>>(sql: string, valeurs: unknown[] = []): Promise<T[]> {
  const admin = ouvrirPool('admin');
  try {
    return (await admin.query<T>(sql, valeurs)).rows;
  } finally {
    await admin.end();
  }
}
