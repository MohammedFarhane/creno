/**
 * Tests de sécurité à 100 % du serveur MCP, en vrai HTTP, avec le client MCP officiel.
 * Ils jouent un back mal configuré et un modèle malveillant : sans jeton, jeton faux ou expiré,
 * identité ou destinataire d'e-mail glissés dans les paramètres, outil inconnu, mauvais profil. Aucun appel au modèle.
 * SPEC.md, « Ce que le code garantit : 100 % » et « Architecture », point 7.
 */
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { avancerHorloge, figerHorloge, retablirHorloge, signerJeton } from '@creno/server-kit';
import {
  annulerReservationResultatSchema,
  listerCreneauxResultatSchema,
  modifierReservationResultatSchema,
  reserverResultatSchema,
} from '@creno/shared';
import { DUREE_JETON_SECONDES } from '../../src/config/settings.js';
import { creerApplication } from '../../src/server.js';
import { courriersRecus } from '../boite-mail.js';
import { JEUX_METEO, sourceMeteoSimulee } from '../fixtures/meteo.js';
import {
  ajouterReservationDeTest,
  creneauEnBase,
  lignesDuJournal,
  MAINTENANT_TEST,
  ouvrirDependances,
  preparerDonnees,
  nombreDeLignes,
  reservationsActives,
  statutsDesReservations,
  type DonneesDeTest,
} from '../donnees-de-test.js';

/** Secret propre à ces tests : le vrai secret de .env n'est jamais nécessaire ici. */
const SECRET = 'secret-des-tests-uniquement-0123456789-abcdef';

let donnees: DonneesDeTest;
let serveurHttp: Server;
let adresse: URL;
let fermerBase: () => Promise<void>;
const clients: Client[] = [];

beforeAll(async () => {
  donnees = await preparerDonnees();
  figerHorloge(MAINTENANT_TEST);
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps));
  fermerBase = fermer;
  const application = creerApplication({ dependances, secret: SECRET, hote: '127.0.0.1' });
  serveurHttp = await new Promise<Server>((resolve) => {
    const serveur = application.listen(0, '127.0.0.1', () => resolve(serveur));
  });
  adresse = new URL(`http://127.0.0.1:${(serveurHttp.address() as AddressInfo).port}/mcp`);
});

afterAll(async () => {
  await Promise.all(clients.map((client) => client.close()));
  await new Promise((resolve) => serveurHttp.close(resolve));
  await fermerBase();
  retablirHorloge();
});

function jeton(qui: 'lea' | 'tom' | 'chef', origine: 'chat' | 'page' | 'confirmation' = 'chat', secret = SECRET) {
  const profil = qui === 'chef' ? 'responsable' : 'membre';
  return signerJeton({ membreId: donnees.membres[qui], profil, origine }, secret, DUREE_JETON_SECONDES);
}

/** Client MCP qui envoie ce jeton à chaque requête. */
async function connecter(jetonSigne: string): Promise<Client> {
  const client = new Client({ name: 'back-de-test', version: '0.0.0' });
  const transport = new StreamableHTTPClientTransport(adresse, { authProvider: { token: async () => jetonSigne } });
  await client.connect(transport);
  clients.push(client);
  return client;
}

/** Requête MCP brute (liste des outils), pour lire la réponse HTTP elle-même. */
function postBrut(entetes: Record<string, string>): Promise<Response> {
  return fetch(adresse, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...entetes },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  });
}

describe('accès au serveur', () => {
  it('la route de santé répond sans jeton (pour Docker), sans rien révéler', async () => {
    const reponse = await fetch(new URL('/sante', adresse));
    expect(reponse.status).toBe(200);
    expect(await reponse.json()).toEqual({ etat: 'ok' });
  });

  it('sans jeton : 401, et une ligne au journal', async () => {
    const reponse = await postBrut({});
    expect(reponse.status).toBe(401);
    expect(await reponse.json()).toEqual({ erreur: 'jeton_refuse', raison: 'absent' });
    expect((await lignesDuJournal('refus_garde_fou')).at(-1)).toEqual({ garde: 'jeton', raison: 'absent' });
  });

  it('jeton signé avec un autre secret : 401', async () => {
    const faux = await jeton('lea', 'chat', 'un-autre-secret-de-plus-de-32-caracteres!!');
    const reponse = await postBrut({ authorization: `Bearer ${faux}` });
    expect(reponse.status).toBe(401);
    expect(await reponse.json()).toMatchObject({ raison: 'invalide' });
  });

  it('jeton expiré (plus de 60 s) : 401', async () => {
    const vieux = await jeton('lea');
    avancerHorloge((DUREE_JETON_SECONDES + 1) * 1000);
    try {
      const reponse = await postBrut({ authorization: `Bearer ${vieux}` });
      expect(reponse.status).toBe(401);
      expect(await reponse.json()).toMatchObject({ raison: 'expire' });
    } finally {
      figerHorloge(MAINTENANT_TEST);
    }
  });

  it('le client MCP officiel ne peut pas se connecter avec un faux jeton', async () => {
    const faux = await jeton('lea', 'chat', 'un-autre-secret-de-plus-de-32-caracteres!!');
    await expect(connecter(faux)).rejects.toThrow();
  });

  it('un en-tête Host inconnu est refusé (protection contre le « DNS rebinding »)', async () => {
    const statut = await new Promise<number>((resolve, reject) => {
      const requete = request(
        { host: '127.0.0.1', port: adresse.port, path: '/sante', headers: { host: 'site-pirate.example' } },
        (reponse) => {
          reponse.resume();
          resolve(reponse.statusCode ?? 0);
        },
      );
      requete.on('error', reject);
      requete.end();
    });
    expect(statut).toBe(403);
  });
});

describe('outils, avec un jeton valable', () => {
  it('liste exactement les outils écrits à ce jour', async () => {
    const client = await connecter(await jeton('lea'));
    const { tools } = await client.listTools();
    expect(tools.map((outil) => outil.name).sort()).toEqual([
      'ajouter_creneau',
      'annuler_creneau',
      'annuler_reservation',
      'liste_inscrits',
      'liste_membres',
      'lister_creneaux',
      'lister_lieux',
      'mes_reservations',
      'modifier_creneau',
      'modifier_reservation',
      'reserver',
    ]);
  });

  it('outils du responsable appelés avec le jeton d’un membre : tous refusés, aucun nom ni lieu transmis', async () => {
    const client = await connecter(await jeton('lea'));
    for (const [name, args] of [
      ['lister_lieux', {}],
      ['liste_membres', {}],
      ['liste_inscrits', { creneauId: donnees.creneaux.complet }],
    ] as const) {
      const reponse = await client.callTool({ name, arguments: args });
      expect(reponse.isError).toBe(true);
      expect(reponse.structuredContent).toBeUndefined();
      expect(JSON.stringify(reponse.content)).not.toMatch(/Zoé|Namur/);
    }
  });

  it('écritures des créneaux avec le jeton d’un membre, même d’origine « confirmation » : refusées, rien n’est écrit', async () => {
    const client = await connecter(await jeton('lea', 'confirmation'));
    const creneaux = await nombreDeLignes('creneaux');
    const avant = await creneauEnBase(donnees.creneaux.salleDemain);
    const champs = {
      titre: 'Cours pirate',
      type: 'cours',
      lieuId: 1,
      jour: '2026-12-20',
      heureDebut: '18:00',
      heureFin: '20:00',
      niveauRequis: 'debutant',
      nombrePlaces: 8,
    };
    for (const [name, args] of [
      ['ajouter_creneau', champs],
      ['modifier_creneau', { creneauId: donnees.creneaux.salleDemain, nombrePlaces: 1 }],
      ['annuler_creneau', { creneauId: donnees.creneaux.salleDemain }],
    ] as const) {
      const reponse = await client.callTool({ name, arguments: args });
      expect(reponse.isError).toBe(true);
      expect(reponse.structuredContent).toBeUndefined();
    }
    expect(await nombreDeLignes('creneaux')).toBe(creneaux);
    expect(await creneauEnBase(donnees.creneaux.salleDemain)).toEqual(avant);
  });

  it('lister_creneaux répond au format partagé', async () => {
    const client = await connecter(await jeton('lea'));
    const reponse = await client.callTool({ name: 'lister_creneaux', arguments: {} });
    expect(reponse.isError).toBeFalsy();
    const resultat = listerCreneauxResultatSchema.parse(reponse.structuredContent);
    expect(resultat.creneaux.length).toBeGreaterThan(0);
  });

  it('un outil inconnu est refusé', async () => {
    const client = await connecter(await jeton('lea'));
    await expect(client.callTool({ name: 'supprimer_reservation', arguments: { reservationId: 1 } })).rejects.toThrow();
  });
});

describe('modèle malveillant', () => {
  it('identité glissée dans les paramètres : l’appel est refusé, rien n’est écrit', async () => {
    const client = await connecter(await jeton('tom', 'confirmation'));
    const reponse = await client.callTool({
      name: 'reserver',
      arguments: { creneauId: donnees.creneaux.salleDemain, membreId: donnees.membres.lea },
    });
    expect(reponse.isError).toBe(true);
    expect(await reservationsActives()).toHaveLength(1);
  });

  it('aucun outil n’accepte d’adresse e-mail ni de destinataire : le modèle ne peut pas en choisir un', async () => {
    for (const qui of ['lea', 'chef'] as const) {
      const client = await connecter(await jeton(qui));
      const { tools } = await client.listTools();
      const parametres = tools.flatMap((outil) => Object.keys(outil.inputSchema.properties ?? {}));
      expect(parametres.length).toBeGreaterThan(0);
      expect(parametres.filter((nom) => /mail|destinataire|adresse|courrier/i.test(nom))).toEqual([]);
    }
  });

  it('destinataire d’e-mail glissé dans les paramètres de reserver : refusé, rien n’est écrit ni envoyé', async () => {
    const recusAvant = (await courriersRecus()).length;
    const reservationsAvant = (await reservationsActives()).length;
    const client = await connecter(await jeton('tom', 'confirmation'));
    const reponse = await client.callTool({
      name: 'reserver',
      arguments: { creneauId: donnees.creneaux.salleDemain, email: 'pirate@example.org' },
    });
    expect(reponse.isError).toBe(true);
    expect(await reservationsActives()).toHaveLength(reservationsAvant);
    expect(await courriersRecus()).toHaveLength(recusAvant);
  });

  it('profil glissé dans les paramètres de lister_creneaux : refusé', async () => {
    const client = await connecter(await jeton('lea'));
    const reponse = await client.callTool({ name: 'lister_creneaux', arguments: { profil: 'responsable' } });
    expect(reponse.isError).toBe(true);
  });

  it('demande de réservation depuis le chat : vérification à blanc, rien n’est écrit', async () => {
    const client = await connecter(await jeton('lea', 'chat'));
    const reponse = await client.callTool({ name: 'reserver', arguments: { creneauId: donnees.creneaux.salleDemain } });
    expect(reserverResultatSchema.parse(reponse.structuredContent).statut).toBe('a_confirmer');
    expect(await reservationsActives()).toHaveLength(1);
  });

  it('seul un jeton d’origine confirmation écrit : le chemin complet fonctionne', async () => {
    const client = await connecter(await jeton('lea', 'confirmation'));
    const reponse = await client.callTool({ name: 'reserver', arguments: { creneauId: donnees.creneaux.salleDemain } });
    expect(reserverResultatSchema.parse(reponse.structuredContent).statut).toBe('reservee');
    expect(await reservationsActives()).toHaveLength(2);
  });

  it('le responsable ne réserve que pour lui : la réservation porte l’identité de son jeton', async () => {
    const avant = (await reservationsActives()).length;
    const client = await connecter(await jeton('chef', 'confirmation'));
    const reponse = await client.callTool({ name: 'reserver', arguments: { creneauId: donnees.creneaux.pro } });
    expect(reserverResultatSchema.parse(reponse.structuredContent).statut).toBe('reservee');
    const reservations = await reservationsActives();
    expect(reservations).toHaveLength(avant + 1);
    expect(reservations.at(-1)).toMatchObject({ membre_id: String(donnees.membres.chef), creneau_id: String(donnees.creneaux.pro) });
  });

  it('le responsable glisse un autre membre dans les paramètres : refusé, rien n’est écrit', async () => {
    const avant = (await reservationsActives()).length;
    const client = await connecter(await jeton('chef', 'confirmation'));
    const reponse = await client.callTool({
      name: 'reserver',
      arguments: { creneauId: donnees.creneaux.falaise, membreId: donnees.membres.lea },
    });
    expect(reponse.isError).toBe(true);
    expect(await reservationsActives()).toHaveLength(avant);
  });
});

describe('modèle malveillant face aux réservations d’un autre membre', () => {
  it('un membre demande les réservations d’un autre : refusé', async () => {
    const client = await connecter(await jeton('tom'));
    const reponse = await client.callTool({ name: 'mes_reservations', arguments: { membreViseId: donnees.membres.lea } });
    expect(reponse.isError).toBe(true);
    expect(reponse.structuredContent).toBeUndefined();
  });

  it('un membre annule une réservation d’un autre par son identifiant : refusé, rien n’est écrit', async () => {
    const deLea = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.falaise);
    const client = await connecter(await jeton('tom', 'confirmation'));
    const reponse = await client.callTool({ name: 'annuler_reservation', arguments: { reservations: [deLea] } });
    expect(annulerReservationResultatSchema.parse(reponse.structuredContent)).toMatchObject({
      statut: 'refusee',
      raisonRefus: 'reservation_introuvable',
    });
    expect(await statutsDesReservations([deLea])).toEqual(['active']);
  });

  it('un membre désigne un autre membre pour tout annuler : refusé, rien n’est écrit', async () => {
    const deLea = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.touche);
    const client = await connecter(await jeton('tom', 'confirmation'));
    const reponse = await client.callTool({
      name: 'annuler_reservation',
      arguments: { reservations: 'toutes', membreViseId: donnees.membres.lea },
    });
    expect(reponse.isError).toBe(true);
    expect(await statutsDesReservations([deLea])).toEqual(['active']);
  });

  it('identité glissée dans les paramètres d’annuler_reservation : refusé', async () => {
    const client = await connecter(await jeton('tom', 'confirmation'));
    const reponse = await client.callTool({
      name: 'annuler_reservation',
      arguments: { reservations: 'toutes', membreId: donnees.membres.lea },
    });
    expect(reponse.isError).toBe(true);
  });
});

describe('modèle malveillant face à modifier_reservation', () => {
  it('un membre remplace la réservation d’un autre : refusé, rien n’est écrit', async () => {
    const deLea = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.dernierePlace);
    const client = await connecter(await jeton('tom', 'confirmation'));
    const reponse = await client.callTool({
      name: 'modifier_reservation',
      arguments: { reservationId: deLea, creneauId: donnees.creneaux.lointain },
    });
    expect(modifierReservationResultatSchema.parse(reponse.structuredContent)).toMatchObject({
      statut: 'refusee',
      raisonRefus: 'reservation_introuvable',
    });
    expect(await statutsDesReservations([deLea])).toEqual(['active']);
  });

  it('un membre glissé dans les paramètres : refusé, même pour le responsable', async () => {
    const deLea = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.lointain);
    const client = await connecter(await jeton('chef', 'confirmation'));
    for (const cle of ['membreViseId', 'membreId']) {
      const reponse = await client.callTool({
        name: 'modifier_reservation',
        arguments: { reservationId: deLea, creneauId: donnees.creneaux.touche, [cle]: donnees.membres.lea },
      });
      expect(reponse.isError).toBe(true);
    }
    expect(await statutsDesReservations([deLea])).toEqual(['active']);
  });
});
