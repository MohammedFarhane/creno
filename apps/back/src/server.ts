/**
 * Démarrage du back : base (compte creno_back), journal, puis écoute.
 * Dans Docker, seul le conteneur du front lui parle (SPEC.md, « Docker »).
 */
import { pathToFileURL } from 'node:url';
import { creerJournal } from '@creno/server-kit';
import { creerApplication } from './app.js';
import { lireEnvServeur } from './config/env.js';
import { creerPoolBack } from './db/pool.js';

function main(): void {
  const env = lireEnvServeur();
  const db = creerPoolBack({ hote: env.DB_HOST, port: env.DB_PORT, base: env.DB_NAME, motDePasse: env.DB_BACK_PASSWORD });
  const application = creerApplication({
    db,
    journal: creerJournal(db, [env.DB_BACK_PASSWORD]),
    originesPermises: [env.FRONT_ORIGIN],
  });
  const serveurHttp = application.listen(env.BACK_PORT, env.BACK_BIND_HOST, () => {
    console.log(`Back à l'écoute sur ${env.BACK_BIND_HOST}:${env.BACK_PORT}.`);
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
