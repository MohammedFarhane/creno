/**
 * Entrée du back : ajoute les comptes de démonstration, puis s'arrête (SPEC.md, « Comptes »).
 * À lancer avant le script des créneaux, qui a besoin des deux figurants.
 * Le mot de passe vient de DEMO_PASSWORD et n'est jamais affiché.
 */
import { pathToFileURL } from 'node:url';
import { messageDErreur } from '@creno/server-kit';
import { lireEnvDemo } from './config/env.js';
import { creerPoolBack } from './db/pool.js';
import { ajouterComptesDemo } from './demo/comptes-demo.js';

async function main(): Promise<void> {
  const env = lireEnvDemo();
  const db = creerPoolBack({ hote: env.DB_HOST, port: env.DB_PORT, base: env.DB_NAME, motDePasse: env.DB_BACK_PASSWORD });
  try {
    const rapport = await ajouterComptesDemo(db, env.DEMO_PASSWORD);
    console.log(`Comptes ajoutés : ${rapport.ajoutes.length}. Comptes remis à neuf (mot de passe, blocage levé) : ${rapport.remisANeuf.length}.`);
    for (const email of [...rapport.ajoutes, ...rapport.remisANeuf]) {
      console.log(`  ${email}`);
    }
    console.log('Mot de passe commun : la valeur de DEMO_PASSWORD dans .env.');
  } finally {
    await db.end();
  }
}

// Lancé directement (node dist/demo.js) : on travaille. Importé (tests) : on ne fait rien.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((erreur: unknown) => {
    console.error(messageDErreur(erreur));
    process.exitCode = 1;
  });
}
