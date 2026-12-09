/**
 * Tests du jeton signé, côté attaquant : jeton absent, expiré, faux, modifié, sans signature,
 * destiné à un autre service ou au contenu inventé. Chaque cas doit être refusé.
 * SPEC.md, « Ce que le code garantit : 100 % » (appel sans jeton, jeton faux ou expiré).
 */
import { SignJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { avancerHorloge, figerHorloge, retablirHorloge } from './horloge.js';
import { JetonInvalideError, signerJeton, verifierJeton, type Identite } from './jeton.js';

const SECRET = 'secret-de-test-assez-long-pour-hs256-0123456789';
const AUTRE_SECRET = 'un-autre-secret-de-test-assez-long-0123456789';
const DUREE = 60;
const identite: Identite = { membreId: 7, profil: 'membre', origine: 'chat' };

/** Signe un jeton à la main, pour fabriquer des jetons qu'un attaquant pourrait envoyer. */
function signerALaMain(
  contenu: Record<string, unknown>,
  options: { audience?: string; dureeSecondes?: number; secret?: string } = {},
): Promise<string> {
  const debut = new Date('2026-12-12T10:00:00+01:00');
  return new SignJWT(contenu)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('creno-back')
    .setAudience(options.audience ?? 'creno-tools-server')
    .setIssuedAt(debut)
    .setExpirationTime(new Date(debut.getTime() + (options.dureeSecondes ?? DUREE) * 1000))
    .sign(new TextEncoder().encode(options.secret ?? SECRET));
}

/** Vérifie que la promesse est refusée avec la raison attendue. */
async function attendreRefus(promesse: Promise<unknown>, raison: string): Promise<void> {
  await expect(promesse).rejects.toBeInstanceOf(JetonInvalideError);
  await expect(promesse).rejects.toMatchObject({ raison });
}

beforeEach(() => {
  figerHorloge('2026-12-12T10:00:00+01:00');
});

afterEach(() => {
  retablirHorloge();
});

describe('jeton valide', () => {
  it('rend l’identité signée', async () => {
    const jeton = await signerJeton(identite, SECRET, DUREE);
    await expect(verifierJeton(jeton, SECRET, DUREE)).resolves.toEqual(identite);
  });

  it('reste valable 59 secondes après sa signature', async () => {
    const jeton = await signerJeton(identite, SECRET, DUREE);
    avancerHorloge(59_000);
    await expect(verifierJeton(jeton, SECRET, DUREE)).resolves.toEqual(identite);
  });
});

describe('jeton refusé', () => {
  it('absent ou vide', async () => {
    await attendreRefus(verifierJeton(undefined, SECRET, DUREE), 'absent');
    await attendreRefus(verifierJeton('', SECRET, DUREE), 'absent');
  });

  it('expiré : 61 secondes après sa signature', async () => {
    const jeton = await signerJeton(identite, SECRET, DUREE);
    avancerHorloge(61_000);
    await attendreRefus(verifierJeton(jeton, SECRET, DUREE), 'expire');
  });

  it('signé avec un autre secret', async () => {
    const jeton = await signerJeton(identite, AUTRE_SECRET, DUREE);
    await attendreRefus(verifierJeton(jeton, SECRET, DUREE), 'invalide');
  });

  it('modifié après signature : un membre qui se déclare responsable', async () => {
    const jeton = await signerJeton(identite, SECRET, DUREE);
    const [entete, contenu, signature] = jeton.split('.');
    const original = JSON.parse(Buffer.from(contenu ?? '', 'base64url').toString()) as object;
    const falsifie = Buffer.from(JSON.stringify({ ...original, profil: 'responsable' })).toString(
      'base64url',
    );
    await attendreRefus(verifierJeton(`${entete}.${falsifie}.${signature}`, SECRET, DUREE), 'invalide');
  });

  it('sans signature (algorithme « none »)', async () => {
    const entete = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const contenu = Buffer.from(
      JSON.stringify({
        sub: '7',
        profil: 'responsable',
        origine: 'confirmation',
        iss: 'creno-back',
        aud: 'creno-tools-server',
        iat: 1_765_530_000,
        exp: 1_765_530_060,
      }),
    ).toString('base64url');
    await attendreRefus(verifierJeton(`${entete}.${contenu}.`, SECRET, DUREE), 'invalide');
  });

  it('destiné à un autre service', async () => {
    const jeton = await signerALaMain(
      { sub: '7', profil: 'membre', origine: 'chat' },
      { audience: 'un-autre-service' },
    );
    await attendreRefus(verifierJeton(jeton, SECRET, DUREE), 'invalide');
  });

  it('avec un profil ou une origine inventés', async () => {
    const profilInvente = await signerALaMain({ sub: '7', profil: 'admin', origine: 'chat' });
    await attendreRefus(verifierJeton(profilInvente, SECRET, DUREE), 'invalide');
    const origineInventee = await signerALaMain({ sub: '7', profil: 'membre', origine: 'modele' });
    await attendreRefus(verifierJeton(origineInventee, SECRET, DUREE), 'invalide');
  });

  it('avec un identifiant de membre qui n’est pas un entier positif', async () => {
    const jeton = await signerALaMain({ sub: 'tous', profil: 'membre', origine: 'chat' });
    await attendreRefus(verifierJeton(jeton, SECRET, DUREE), 'invalide');
  });

  it('signé pour une heure : refusé après 60 secondes malgré sa date d’expiration', async () => {
    const jeton = await signerALaMain(
      { sub: '7', profil: 'membre', origine: 'chat' },
      { dureeSecondes: 3600 },
    );
    avancerHorloge(61_000);
    await attendreRefus(verifierJeton(jeton, SECRET, DUREE), 'expire');
  });

  it('n’importe quel texte', async () => {
    await attendreRefus(verifierJeton('pas-un-jeton', SECRET, DUREE), 'invalide');
  });
});

describe('configuration', () => {
  it('refuse un secret trop court, à la signature comme à la vérification', async () => {
    await expect(signerJeton(identite, 'court', DUREE)).rejects.toThrow('TOKEN_SECRET');
    await expect(verifierJeton('x', 'court', DUREE)).rejects.toThrow('TOKEN_SECRET');
  });

  it('refuse de signer une identité mal formée', async () => {
    const mauvaise = { membreId: 0, profil: 'membre', origine: 'chat' } as Identite;
    await expect(signerJeton(mauvaise, SECRET, DUREE)).rejects.toThrow();
  });
});
