/**
 * Démarrage du back : base (compte creno_back), journal, Claude, client du serveur d'outils, puis écoute.
 * Dans Docker, seul le conteneur du front lui parle (SPEC.md, « Docker »).
 */
import { pathToFileURL } from 'node:url';
import { creerJournal } from '@creno/server-kit';
import { creerModeleClaude } from './agent/client.js';
import { creerApplication } from './app.js';
import { lireEnvServeur } from './config/env.js';
import { creerPoolBack } from './db/pool.js';
import { creerClientOutils } from './tools-client/client-outils.js';

function main(): void {
  const env = lireEnvServeur();
  const db = creerPoolBack({ hote: env.DB_HOST, port: env.DB_PORT, base: env.DB_NAME, motDePasse: env.DB_BACK_PASSWORD });
  const outils = creerClientOutils({ url: new URL(env.TOOLS_URL), secret: env.TOKEN_SECRET });
  const application = creerApplication({
    db,
    // Les valeurs des secrets sont masquées partout où elles apparaîtraient dans le journal.
    journal: creerJournal(db, [env.DB_BACK_PASSWORD, env.ANTHROPIC_API_KEY, env.TOKEN_SECRET]),
    originesPermises: [env.FRONT_ORIGIN],
    modele: creerModeleClaude(env.ANTHROPIC_API_KEY),
    outils,
    secretEmpreinte: env.TOKEN_SECRET,
  });
  const serveurHttp = application.listen(env.BACK_PORT, env.BACK_BIND_HOST, () => {
    console.log(`Back à l'écoute sur ${env.BACK_BIND_HOST}:${env.BACK_PORT}.`);
  });

  // Arrêt propre demandé par Docker : on finit les requêtes en cours, puis on ferme la base.
  process.on('SIGTERM', () => {
    serveurHttp.close(() => {
      void outils.fermer().finally(() => db.end());
    });
  });
}

// Lancé directement (node dist/server.js) : on démarre. Importé (tests) : on ne fait rien.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
