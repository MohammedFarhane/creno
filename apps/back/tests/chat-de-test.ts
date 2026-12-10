/**
 * Outils des tests du chat : le back en vrai HTTP, branché sur le vrai serveur d'outils et la base de test,
 * avec un faux modèle remplaçable à chaque test et un espion qui note les appels d'outils envoyés par le back.
 */
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { creerJournal, maintenant, type Identite } from '@creno/server-kit';
import type pg from 'pg';
import { ouvrirPool } from '../../tools-server/tests/base-de-test.js';
import { preparerDonnees, type DonneesDeTest, type NomMembre } from '../../tools-server/tests/donnees-de-test.js';
import type { Modele } from '../src/agent/client.js';
import { creerApplication } from '../src/app.js';
import { empreinteCookie, NOM_COOKIE_SESSION, ouvrirSession } from '../src/auth/sessions.js';
import { creerClientOutils, type ClientOutils } from '../src/tools-client/client-outils.js';
import { MODELE_INTERDIT, ORIGINE_FRONT } from './back-de-test.js';
import { demarrerServeurOutils, SECRET_TEST, type ServeurOutilsDeTest } from './outils-de-test.js';

/** Un appel d'outil tel que le back l'a envoyé au serveur d'outils. */
export interface AppelEspionne {
  readonly identite: Identite;
  readonly outil: string;
  readonly parametres: Record<string, unknown>;
}

export interface ChatDeTest {
  readonly donnees: DonneesDeTest;
  /** Connexion du back à la base de test (compte creno_back). */
  readonly db: pg.Pool;
  /** Appels d'outils envoyés par le back depuis le début du fichier de test. */
  readonly appelsOutils: AppelEspionne[];
  /** Remplace le modèle pour les prochains messages. */
  utiliserModele(modele: Modele): void;
  /** Ouvre une session neuve (donc une conversation neuve) à l'heure de l'horloge ; rend le cookie à envoyer. */
  seConnecter(qui: NomMembre): Promise<string>;
  /** Envoie un corps à `POST /api/chat`, avec l'origine du front. */
  envoyer(cookie: string | null, corps: unknown, origine?: string): Promise<Response>;
  /** Numéro de la conversation en cours d'une session, lu en base (le navigateur ne le connaît pas). */
  conversationDe(cookie: string): Promise<string>;
  fermer(): Promise<void>;
}

/** Remet la base de test à zéro avec ses données, lance le serveur d'outils puis le back, sur des ports libres. */
export async function demarrerChat(): Promise<ChatDeTest> {
  const donnees = await preparerDonnees();
  const serveurOutils: ServeurOutilsDeTest = await demarrerServeurOutils();
  const reel = creerClientOutils({ url: serveurOutils.url, secret: SECRET_TEST });
  const appelsOutils: AppelEspionne[] = [];
  const outils: ClientOutils = {
    appeler(identite, outil, parametres) {
      appelsOutils.push({ identite, outil, parametres });
      return reel.appeler(identite, outil, parametres);
    },
    fermer: () => reel.fermer(),
  };

  let modeleCourant: Modele = MODELE_INTERDIT;
  const db = ouvrirPool('back');
  const application = creerApplication({
    db,
    journal: creerJournal(db, []),
    originesPermises: [ORIGINE_FRONT],
    modele: { envoyer: (demande) => modeleCourant.envoyer(demande) },
    outils,
  });
  const serveur = await new Promise<Server>((resolve) => {
    const s = application.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;

  return {
    donnees,
    db,
    appelsOutils,
    utiliserModele(modele) {
      modeleCourant = modele;
    },
    async seConnecter(qui) {
      return `${NOM_COOKIE_SESSION}=${await ouvrirSession(db, donnees.membres[qui], maintenant())}`;
    },
    envoyer(cookie, corps, origine = ORIGINE_FRONT) {
      const entetes: Record<string, string> = { 'content-type': 'application/json', origin: origine };
      if (cookie !== null) entetes.cookie = cookie;
      return fetch(`${base}/api/chat`, { method: 'POST', headers: entetes, body: JSON.stringify(corps) });
    },
    async conversationDe(cookie) {
      const valeur = cookie.split('=')[1] as string;
      const { rows } = await db.query<{ conversation_id: string }>('SELECT conversation_id FROM sessions WHERE empreinte = $1', [
        empreinteCookie(valeur),
      ]);
      return rows[0]?.conversation_id as string;
    },
    async fermer() {
      await new Promise((resolve) => serveur.close(resolve));
      await outils.fermer();
      await serveurOutils.fermer();
      await db.end();
    },
  };
}
