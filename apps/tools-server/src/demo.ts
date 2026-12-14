/**
 * Entrée 4 du serveur d'outils : ajoute les créneaux de démonstration, puis s'arrête (SPEC.md, « Créneaux de démonstration »).
 * Elle écrit avec le compte creno_tools et les requêtes du serveur d'outils : la porte unique est respectée.
 * À lancer après le script des comptes du back, qui ajoute les figurants.
 */
import { pathToFileURL } from 'node:url';
import { creerJournal, maintenant } from '@creno/server-kit';
import { lireEnvDemo } from './config/env.js';
import { SEMAINES_DE_DEMONSTRATION } from './config/settings.js';
import { creerPoolOutils } from './db/pool.js';
import { ajouterCreneauxDemo, SANS_COURRIER, SANS_METEO } from './demo/creneaux-demo.js';

async function main(): Promise<void> {
  const env = lireEnvDemo();
  const db = creerPoolOutils({ hote: env.DB_HOST, port: env.DB_PORT, base: env.DB_NAME, motDePasse: env.DB_TOOLS_PASSWORD });
  try {
    const dependances = { db, meteo: SANS_METEO, journal: creerJournal(db, [env.DB_TOOLS_PASSWORD]), poste: SANS_COURRIER };
    const rapport = await ajouterCreneauxDemo(dependances, maintenant(), SEMAINES_DE_DEMONSTRATION);
    console.log(`Créneaux ajoutés : ${rapport.ajoutes}. Déjà présents : ${rapport.dejaPresents}.`);
    console.log('Atelier complet (deux figurants) :');
    for (const ligne of rapport.figurants) {
      console.log(`  ${ligne}`);
    }
  } finally {
    await db.end();
  }
}

// Lancé directement (node dist/demo.js) : on travaille. Importé (tests) : on ne fait rien.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((erreur: unknown) => {
    console.error(erreur instanceof Error ? erreur.message : erreur);
    process.exitCode = 1;
  });
}
