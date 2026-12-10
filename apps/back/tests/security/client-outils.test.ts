/**
 * Tests de sécurité du client des outils (SPEC.md, « Architecture », points 7 et 10), contre le vrai serveur d'outils.
 * Une seule connexion sert tout le monde : chaque appel doit pourtant porter l'identité de sa propre personne,
 * même quand plusieurs personnes appellent en même temps.
 */
import { figerHorloge, retablirHorloge } from '@creno/server-kit';
import { reserverResultatSchema } from '@creno/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { creerClientOutils, type ClientOutils } from '../../src/tools-client/client-outils.js';
import { MAINTENANT_TEST, preparerDonnees, type DonneesDeTest } from '../../../tools-server/tests/donnees-de-test.js';
import { demarrerServeurOutils, portLibre, SECRET_TEST, type ServeurOutilsDeTest } from '../outils-de-test.js';

let donnees: DonneesDeTest;
let serveur: ServeurOutilsDeTest;
let client: ClientOutils;

beforeAll(async () => {
  donnees = await preparerDonnees();
  figerHorloge(MAINTENANT_TEST);
  serveur = await demarrerServeurOutils();
  client = creerClientOutils({ url: serveur.url, secret: SECRET_TEST });
});

afterAll(async () => {
  await client.fermer();
  await serveur.fermer();
  retablirHorloge();
});

/** Vérification à blanc de `reserver` sur la sortie en falaise (niveau intermédiaire requis). */
async function reserverFalaise(qui: 'lea' | 'tom', parQuel: ClientOutils = client) {
  const resultat = await parQuel.appeler(
    { membreId: donnees.membres[qui], profil: 'membre', origine: 'chat' },
    'reserver',
    { creneauId: donnees.creneaux.falaise },
  );
  return reserverResultatSchema.parse(resultat.structuredContent);
}

describe('client des outils', () => {
  it('l’identité de l’appel arrive au serveur d’outils : Léa (intermédiaire) peut, Tom (débutant) non', async () => {
    expect((await reserverFalaise('lea')).statut).toBe('a_confirmer');
    expect((await reserverFalaise('tom')).raisonRefus).toBe('niveau_insuffisant');
  });

  it('vingt appels simultanés de Léa et de Tom, mêlés : chacun reçoit le résultat calculé pour lui', async () => {
    const ordre = Array.from({ length: 20 }, (_, i) => (i % 3 === 0 ? 'tom' : 'lea') as 'lea' | 'tom');
    const resultats = await Promise.all(ordre.map((qui) => reserverFalaise(qui)));
    resultats.forEach((resultat, i) => {
      expect(resultat.statut).toBe(ordre[i] === 'lea' ? 'a_confirmer' : 'refusee');
    });
  });

  it('vingt appels simultanés pendant l’ouverture de la connexion : chacun garde son identité', async () => {
    // Le moment le plus risqué : tous les appels attendent ensemble que la connexion s'ouvre, puis partent.
    const neuf = creerClientOutils({ url: serveur.url, secret: SECRET_TEST });
    const ordre = Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? 'tom' : 'lea') as 'lea' | 'tom');
    try {
      const resultats = await Promise.all(ordre.map((qui) => reserverFalaise(qui, neuf)));
      resultats.forEach((resultat, i) => {
        expect(resultat.statut).toBe(ordre[i] === 'lea' ? 'a_confirmer' : 'refusee');
      });
    } finally {
      await neuf.fermer();
    }
  });

  it('un jeton signé avec un autre secret est refusé : l’appel échoue', async () => {
    const pirate = creerClientOutils({ url: serveur.url, secret: 'un-autre-secret-de-plus-de-32-caracteres' });
    await expect(
      pirate.appeler({ membreId: donnees.membres.lea, profil: 'membre', origine: 'chat' }, 'lister_creneaux', {}),
    ).rejects.toThrow();
    await pirate.fermer();
  });

  it('serveur d’outils arrêté : l’appel échoue ; une fois le serveur revenu, la connexion se rouvre', async () => {
    const port = await portLibre();
    const neuf = creerClientOutils({ url: new URL(`http://127.0.0.1:${port}/mcp`), secret: SECRET_TEST });
    const lea = { membreId: donnees.membres.lea, profil: 'membre', origine: 'chat' } as const;
    await expect(neuf.appeler(lea, 'lister_creneaux', {})).rejects.toThrow();

    const relance = await demarrerServeurOutils(port);
    try {
      expect((await neuf.appeler(lea, 'lister_creneaux', {})).isError).toBeFalsy();
    } finally {
      await neuf.fermer();
      await relance.fermer();
    }
  });

  it('serveur d’outils redémarré après l’ouverture de la connexion : les appels reprennent', async () => {
    const port = await portLibre();
    const neuf = creerClientOutils({ url: new URL(`http://127.0.0.1:${port}/mcp`), secret: SECRET_TEST });
    const lea = { membreId: donnees.membres.lea, profil: 'membre', origine: 'chat' } as const;
    const premier = await demarrerServeurOutils(port);
    expect((await neuf.appeler(lea, 'lister_creneaux', {})).isError).toBeFalsy();
    await premier.fermer();
    await expect(neuf.appeler(lea, 'lister_creneaux', {})).rejects.toThrow();

    const second = await demarrerServeurOutils(port);
    try {
      expect((await neuf.appeler(lea, 'lister_creneaux', {})).isError).toBeFalsy();
    } finally {
      await neuf.fermer();
      await second.fermer();
    }
  });
});
