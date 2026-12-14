/**
 * Entrée 1 du serveur d'outils : le serveur MCP, en HTTP Streamable, sur le réseau interne de Docker.
 * Seul le back l'appelle, avec un jeton signé à chaque requête. Chaque requête reçoit un serveur MCP neuf,
 * construit pour la personne du jeton : rien ne passe d'une requête à l'autre. SPEC.md, « Architecture ».
 */
import { pathToFileURL } from 'node:url';
import { createMcpExpressApp } from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import type { Express } from 'express';
import { creerJournal, creerPoste, type Identite } from '@creno/server-kit';
import { lireEnvServeur } from './config/env.js';
import { DUREE_JETON_SECONDES, EMAIL, JOURS_DE_PREVISION, MEMOIRE_METEO_MINUTES, OPEN_METEO } from './config/settings.js';
import { creerPoolOutils } from './db/pool.js';
import { exigerJeton, identiteDe } from './security/identite.js';
import { enregistrerAjouterCreneau } from './tools/ajouter-creneau.js';
import { enregistrerAnnulerCreneau } from './tools/annuler-creneau.js';
import { enregistrerAnnulerReservation } from './tools/annuler-reservation.js';
import type { Dependances } from './tools/commun.js';
import { enregistrerListeInscrits } from './tools/liste-inscrits.js';
import { enregistrerListeMembres } from './tools/liste-membres.js';
import { enregistrerListerCreneaux } from './tools/lister-creneaux.js';
import { enregistrerListerLieux } from './tools/lister-lieux.js';
import { enregistrerMesReservations } from './tools/mes-reservations.js';
import { enregistrerModifierCreneau } from './tools/modifier-creneau.js';
import { enregistrerModifierReservation } from './tools/modifier-reservation.js';
import { enregistrerReserver } from './tools/reserver.js';
import { creerMemoireMeteo } from './weather/memoire.js';
import { chargerPrevisions } from './weather/open-meteo.js';

/**
 * Noms d'hôte acceptés dans l'en-tête `Host` : le poste, et le nom du service dans Docker.
 * Toute autre valeur est refusée par le SDK (protection contre le « DNS rebinding »).
 */
export const HOTES_AUTORISES = ['localhost', '127.0.0.1', 'tools-server'];

/** Construit le serveur MCP d'une requête : les outils reçoivent l'identité du jeton, pas celle du modèle. */
export function creerServeurMcp(identite: Identite, dependances: Dependances): McpServer {
  const serveur = new McpServer({ name: 'creno-tools-server', version: '0.1.0' });
  enregistrerListerCreneaux(serveur, identite, dependances);
  enregistrerReserver(serveur, identite, dependances);
  enregistrerMesReservations(serveur, identite, dependances);
  enregistrerAnnulerReservation(serveur, identite, dependances);
  enregistrerModifierReservation(serveur, identite, dependances);
  // Outils du responsable : inscrits pour tout le monde, chacun refuse lui-même un autre profil.
  enregistrerListerLieux(serveur, identite, dependances);
  enregistrerListeMembres(serveur, identite, dependances);
  enregistrerListeInscrits(serveur, identite, dependances);
  enregistrerAjouterCreneau(serveur, identite, dependances);
  enregistrerModifierCreneau(serveur, identite, dependances);
  enregistrerAnnulerCreneau(serveur, identite, dependances);
  return serveur;
}

/**
 * Construit l'application HTTP : `/sante` pour Docker, `/mcp` protégée par le jeton.
 * Séparée du démarrage pour que les tests la lancent sur un port libre, avec la base de test.
 *
 * @param options.hote adresse d'écoute, qui règle aussi la protection de l'en-tête `Host`.
 */
export function creerApplication(options: { dependances: Dependances; secret: string; hote: string }): Express {
  const application = createMcpExpressApp({ host: options.hote, allowedHosts: HOTES_AUTORISES });

  application.get('/sante', (_requete, reponse) => {
    reponse.json({ etat: 'ok' });
  });

  const gestionnaire = createMcpHandler(({ authInfo }) => creerServeurMcp(identiteDe(authInfo), options.dependances), {
    onerror: (erreur) => console.error('Erreur MCP :', erreur.message),
  });
  const versNode = toNodeHandler(gestionnaire);
  application.all('/mcp', exigerJeton(options.secret, DUREE_JETON_SECONDES, options.dependances.journal), (requete, reponse) => {
    void versNode(requete, reponse, requete.body);
  });
  return application;
}

/** Démarrage dans le conteneur : base, journal, météo réelle avec mémoire, envoi des e-mails vers Mailpit, puis écoute. */
function main(): void {
  const env = lireEnvServeur();
  const db = creerPoolOutils({
    hote: env.DB_HOST,
    port: env.DB_PORT,
    base: env.DB_NAME,
    motDePasse: env.DB_TOOLS_PASSWORD,
  });
  const dependances: Dependances = {
    db,
    journal: creerJournal(db, [env.TOKEN_SECRET, env.DB_TOOLS_PASSWORD]),
    meteo: creerMemoireMeteo(
      (coordonnees) => chargerPrevisions(coordonnees, { ...OPEN_METEO, joursDePrevision: JOURS_DE_PREVISION }),
      MEMOIRE_METEO_MINUTES,
    ),
    poste: creerPoste({ hote: env.SMTP_HOST, port: env.SMTP_PORT, ...EMAIL }),
  };
  const application = creerApplication({ dependances, secret: env.TOKEN_SECRET, hote: env.TOOLS_BIND_HOST });
  const serveurHttp = application.listen(env.TOOLS_PORT, env.TOOLS_BIND_HOST, () => {
    console.log(`Serveur d'outils à l'écoute sur ${env.TOOLS_BIND_HOST}:${env.TOOLS_PORT}.`);
  });

  // Arrêt propre demandé par Docker : on finit les requêtes en cours, puis on ferme la base.
  process.on('SIGTERM', () => {
    serveurHttp.close(() => {
      void db.end();
    });
  });
}

// Lancé directement (node dist/server.js) : on démarre. Importé (tests) : on ne fait rien.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
