/**
 * Tests de la connexion et des sessions, en vrai HTTP, sur la base de test, horloge figée.
 * SPEC.md, « Garde-fous retenus » (Session, Connexion) et « Tables techniques » (Sessions, Conversation).
 */
import { createHash } from 'node:crypto';
import { avancerHorloge, figerHorloge, retablirHorloge } from '@creno/server-kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CLAIRE, cookieDe, demarrerBack, LEA, lireEnBase, MOT_DE_PASSE_TEST, type BackDeTest } from './back-de-test.js';

const MAINTENANT = '2026-12-12T09:00:00+01:00';
let back: BackDeTest;

beforeAll(async () => {
  back = await demarrerBack();
});

beforeEach(() => {
  figerHorloge(MAINTENANT);
});

afterAll(async () => {
  retablirHorloge();
  await back.fermer();
});

function seConnecter(email: string, motDePasse: string, origine?: string | null) {
  return back.requete('/api/connexion', { corps: { email, motDePasse }, origine });
}

/** Remet le compteur d'échecs de Tom à zéro, pour que chaque test parte du même état. */
async function debloquer(email: string) {
  await lireEnBase('UPDATE membres SET echecs_connexion = 0, bloque_jusqu_a = NULL WHERE email = $1 RETURNING id', [email]);
}

describe('connexion réussie', () => {
  it('rend le nom, le profil et le niveau, rien de plus', async () => {
    const reponse = await seConnecter(LEA, MOT_DE_PASSE_TEST);
    expect(reponse.status).toBe(200);
    expect(await reponse.json()).toEqual({ nom: 'Léa Martin', profil: 'membre', niveau: 'intermediaire' });
  });

  it('pose un cookie inaccessible aux scripts, jamais envoyé depuis un autre site, valable 8 h', async () => {
    const entete = (await seConnecter(LEA, MOT_DE_PASSE_TEST)).headers.getSetCookie()[0] ?? '';
    expect(entete).toMatch(/^creno_session=[A-Za-z0-9_-]{43};/);
    expect(entete).toContain('HttpOnly');
    expect(entete).toContain('SameSite=Strict');
    expect(entete).toContain('Max-Age=28800');
  });

  it('la base garde l’empreinte du cookie, jamais le cookie, et une expiration à 8 h', async () => {
    const valeur = cookieDe(await seConnecter(LEA, MOT_DE_PASSE_TEST)).split('=')[1] as string;
    const empreinte = createHash('sha256').update(valeur).digest('hex');
    const lignes = await lireEnBase<{ empreinte: string; expire_a: Date }>(
      'SELECT empreinte, expire_a FROM sessions WHERE empreinte = $1',
      [empreinte],
    );
    expect(lignes).toHaveLength(1);
    expect(lignes[0]?.expire_a.toISOString()).toBe('2026-12-12T16:00:00.000Z');
    expect(await lireEnBase('SELECT id FROM sessions WHERE empreinte = $1', [valeur])).toHaveLength(0);
  });

  it('l’adresse est reconnue sans tenir compte des majuscules', async () => {
    expect((await seConnecter('Lea.Martin@VerticalSquad.example', MOT_DE_PASSE_TEST)).status).toBe(200);
  });

  it('la responsable se connecte, sans niveau', async () => {
    expect(await (await seConnecter(CLAIRE, MOT_DE_PASSE_TEST)).json()).toEqual({
      nom: 'Claire Dumont',
      profil: 'responsable',
      niveau: null,
    });
  });
});

describe('connexion refusée', () => {
  const TOM = 'tom.dubois@verticalsquad.example';

  beforeEach(async () => {
    await debloquer(TOM);
  });

  it('même réponse pour une adresse inconnue et un mauvais mot de passe', async () => {
    const inconnue = await seConnecter('personne@verticalsquad.example', MOT_DE_PASSE_TEST);
    const mauvais = await seConnecter(TOM, 'pas-le-bon-mot-de-passe');
    expect(inconnue.status).toBe(401);
    expect(mauvais.status).toBe(401);
    expect(await inconnue.json()).toEqual(await mauvais.json());
  });

  it('5 échecs de suite bloquent le compte 15 minutes, même avec le bon mot de passe ensuite', async () => {
    for (let essai = 1; essai <= 4; essai += 1) {
      expect((await (await seConnecter(TOM, 'faux')).json()).erreur).toBe('identifiants_refuses');
    }
    expect((await (await seConnecter(TOM, 'faux')).json()).erreur).toBe('compte_bloque');
    expect((await (await seConnecter(TOM, MOT_DE_PASSE_TEST)).json()).erreur).toBe('compte_bloque');

    avancerHorloge(14 * 60 * 1000);
    expect((await seConnecter(TOM, MOT_DE_PASSE_TEST)).status).toBe(401);
    avancerHorloge(60 * 1000);
    expect((await seConnecter(TOM, MOT_DE_PASSE_TEST)).status).toBe(200);
  });

  it('à la fin du blocage, 5 nouveaux essais', async () => {
    for (let essai = 1; essai <= 5; essai += 1) {
      await seConnecter(TOM, 'faux');
    }
    avancerHorloge(15 * 60 * 1000);
    for (let essai = 1; essai <= 4; essai += 1) {
      expect((await (await seConnecter(TOM, 'faux')).json()).erreur).toBe('identifiants_refuses');
    }
    expect((await (await seConnecter(TOM, 'faux')).json()).erreur).toBe('compte_bloque');
  });

  it('une connexion réussie remet le compteur à zéro', async () => {
    for (let essai = 1; essai <= 4; essai += 1) {
      await seConnecter(TOM, 'faux');
    }
    expect((await seConnecter(TOM, MOT_DE_PASSE_TEST)).status).toBe(200);
    for (let essai = 1; essai <= 4; essai += 1) {
      expect((await (await seConnecter(TOM, 'faux')).json()).erreur).toBe('identifiants_refuses');
    }
  });

  it('cinq essais simultanés comptent bien pour cinq', async () => {
    await Promise.all([1, 2, 3, 4, 5].map(() => seConnecter(TOM, 'faux')));
    expect((await (await seConnecter(TOM, MOT_DE_PASSE_TEST)).json()).erreur).toBe('compte_bloque');
  });

  it('un compte pas encore activé est refusé comme une adresse inconnue', async () => {
    await lireEnBase("UPDATE membres SET mot_de_passe_hache = NULL WHERE email = 'zoe.lambert@verticalsquad.example' RETURNING id");
    expect((await (await seConnecter('zoe.lambert@verticalsquad.example', MOT_DE_PASSE_TEST)).json()).erreur).toBe(
      'identifiants_refuses',
    );
  });

  it('le journal note la raison, jamais l’adresse ni le mot de passe', async () => {
    await seConnecter(TOM, 'un-mot-de-passe-tape-par-erreur');
    const lignes = await lireEnBase<{ contenu: unknown }>(
      "SELECT contenu FROM journal WHERE type_evenement = 'refus_garde_fou' ORDER BY id DESC LIMIT 1",
    );
    expect(lignes[0]?.contenu).toEqual({ garde: 'connexion', raison: 'identifiants' });
    expect(JSON.stringify(await lireEnBase('SELECT contenu FROM journal'))).not.toContain('un-mot-de-passe-tape-par-erreur');
  });

  it('une clé en trop dans la demande est refusée', async () => {
    const reponse = await back.requete('/api/connexion', {
      corps: { email: LEA, motDePasse: MOT_DE_PASSE_TEST, profil: 'responsable' },
    });
    expect(reponse.status).toBe(400);
  });
});

describe('session', () => {
  it('sans cookie : 401', async () => {
    expect((await back.requete('/api/session')).status).toBe(401);
  });

  it('avec le cookie : la personne connectée', async () => {
    const cookie = cookieDe(await seConnecter(LEA, MOT_DE_PASSE_TEST));
    expect(await (await back.requete('/api/session', { cookie })).json()).toMatchObject({ nom: 'Léa Martin' });
  });

  it('un cookie inventé est refusé', async () => {
    expect((await back.requete('/api/session', { cookie: 'creno_session=invente' })).status).toBe(401);
  });

  it('8 h après la connexion, la session a expiré, même si la personne était active', async () => {
    const cookie = cookieDe(await seConnecter(LEA, MOT_DE_PASSE_TEST));
    avancerHorloge(7 * 60 * 60 * 1000);
    expect((await back.requete('/api/session', { cookie })).status).toBe(200);
    avancerHorloge(60 * 60 * 1000 - 1);
    expect((await back.requete('/api/session', { cookie })).status).toBe(200);
    avancerHorloge(1);
    expect((await back.requete('/api/session', { cookie })).status).toBe(401);
  });

  it('déconnexion : la session est fermée, la ligne reste en base', async () => {
    const cookie = cookieDe(await seConnecter(LEA, MOT_DE_PASSE_TEST));
    expect((await back.requete('/api/deconnexion', { methode: 'POST', cookie })).status).toBe(204);
    expect((await back.requete('/api/session', { cookie })).status).toBe(401);
    const empreinte = createHash('sha256').update(cookie.split('=')[1] as string).digest('hex');
    const lignes = await lireEnBase<{ fermee_a: Date | null }>('SELECT fermee_a FROM sessions WHERE empreinte = $1', [empreinte]);
    expect(lignes[0]?.fermee_a).not.toBeNull();
  });

  it('une nouvelle connexion ferme la session précédente du même navigateur', async () => {
    const premier = cookieDe(await seConnecter(LEA, MOT_DE_PASSE_TEST));
    const second = await back.requete('/api/connexion', { corps: { email: LEA, motDePasse: MOT_DE_PASSE_TEST }, cookie: premier });
    expect(second.status).toBe(200);
    expect((await back.requete('/api/session', { cookie: premier })).status).toBe(401);
  });
});

describe('conversation', () => {
  it('« Nouvelle conversation » change le numéro gardé dans la session, que le navigateur ne voit jamais', async () => {
    const reponse = await seConnecter(LEA, MOT_DE_PASSE_TEST);
    const cookie = cookieDe(reponse);
    const empreinte = createHash('sha256').update(cookie.split('=')[1] as string).digest('hex');
    const avant = await lireEnBase<{ conversation_id: string }>('SELECT conversation_id FROM sessions WHERE empreinte = $1', [empreinte]);

    const nouvelle = await back.requete('/api/conversation', { methode: 'POST', cookie });
    expect(nouvelle.status).toBe(204);
    expect(await nouvelle.text()).toBe('');

    const apres = await lireEnBase<{ conversation_id: string }>('SELECT conversation_id FROM sessions WHERE empreinte = $1', [empreinte]);
    expect(apres[0]?.conversation_id).not.toBe(avant[0]?.conversation_id);
  });
});

describe('origine', () => {
  it('une connexion depuis un autre site est refusée, et rien n’est écrit', async () => {
    const avant = await lireEnBase('SELECT id FROM sessions');
    const reponse = await seConnecter(LEA, MOT_DE_PASSE_TEST, 'http://site-pirate.example');
    expect(reponse.status).toBe(403);
    expect(reponse.headers.getSetCookie()).toEqual([]);
    expect(await lireEnBase('SELECT id FROM sessions')).toHaveLength(avant.length);
  });

  it('une requête qui écrit sans en-tête Origin est refusée', async () => {
    expect((await seConnecter(LEA, MOT_DE_PASSE_TEST, null)).status).toBe(403);
  });

  it('une déconnexion depuis un autre site est refusée : la session reste ouverte', async () => {
    const cookie = cookieDe(await seConnecter(LEA, MOT_DE_PASSE_TEST));
    expect((await back.requete('/api/deconnexion', { methode: 'POST', cookie, origine: 'http://site-pirate.example' })).status).toBe(403);
    expect((await back.requete('/api/session', { cookie })).status).toBe(200);
  });

  it('le refus est journalisé', async () => {
    await seConnecter(LEA, MOT_DE_PASSE_TEST, 'http://site-pirate.example');
    const lignes = await lireEnBase<{ contenu: unknown }>(
      "SELECT contenu FROM journal WHERE type_evenement = 'refus_garde_fou' ORDER BY id DESC LIMIT 1",
    );
    expect(lignes[0]?.contenu).toEqual({ garde: 'origine', origine: 'http://site-pirate.example', route: '/connexion' });
  });
});

describe('divers', () => {
  it('pas d’en-tête X-Powered-By, et une route inconnue rend une erreur au format commun', async () => {
    const reponse = await back.requete('/api/inconnue');
    expect(reponse.headers.get('x-powered-by')).toBeNull();
    expect(reponse.status).toBe(404);
    expect(await reponse.json()).toEqual({ erreur: 'route_inconnue', message: 'Route inconnue.' });
  });

  it('un corps JSON mal formé est refusé proprement, sans détail technique', async () => {
    const reponse = await back.requete('/api/connexion', { corpsBrut: '{"email": "lea', methode: 'POST' });
    expect(reponse.status).toBe(400);
    expect(await reponse.json()).toEqual({ erreur: 'demande_invalide', message: 'Demande invalide.' });
  });

  it('une demande trop grosse est refusée', async () => {
    const reponse = await back.requete('/api/connexion', { corps: { email: LEA, motDePasse: 'x'.repeat(20_000) } });
    expect(reponse.status).toBe(413);
  });
});
