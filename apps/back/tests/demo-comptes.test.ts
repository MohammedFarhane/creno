/**
 * Tests du script des comptes de démonstration, sur la base de test, avec le seul compte creno_back.
 * Ils vérifient ce qui est réellement écrit : profils, niveaux, empreintes argon2id, relance sans doublon,
 * blocage levé. SPEC.md, « Comptes ».
 */
import { COMPTES_DEMO } from '@creno/server-kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ouvrirPool, remettreAZero } from '../../tools-server/tests/base-de-test.js';
import { verifierMotDePasse } from '../src/auth/mot-de-passe.js';
import { ajouterComptesDemo } from '../src/demo/comptes-demo.js';

const MOT_DE_PASSE = 'mot-de-passe-de-demonstration';
const back = ouvrirPool('back');

interface LigneMembre {
  email: string;
  nom: string;
  profil: string;
  niveau: string | null;
  mot_de_passe_hache: string | null;
  echecs_connexion: number;
  bloque_jusqu_a: Date | null;
}

/** Les membres tels qu'écrits en base, lus avec le compte administrateur. */
async function membres(): Promise<LigneMembre[]> {
  const admin = ouvrirPool('admin');
  try {
    const { rows } = await admin.query<LigneMembre>(
      'SELECT email, nom, profil, niveau, mot_de_passe_hache, echecs_connexion, bloque_jusqu_a FROM membres ORDER BY id',
    );
    return rows;
  } finally {
    await admin.end();
  }
}

beforeAll(async () => {
  await remettreAZero();
});

afterAll(async () => {
  await back.end();
});

describe('comptes de démonstration', () => {
  it('premier lancement : les six comptes sont ajoutés, avec leur profil et leur niveau', async () => {
    const rapport = await ajouterComptesDemo(back, MOT_DE_PASSE);
    expect(rapport.ajoutes).toEqual(COMPTES_DEMO.map((compte) => compte.email));
    expect(rapport.remisANeuf).toEqual([]);
    expect((await membres()).map(({ email, nom, profil, niveau }) => ({ email, nom, profil, niveau }))).toEqual(
      COMPTES_DEMO.map(({ email, nom, profil, niveau }) => ({ email, nom, profil, niveau })),
    );
  });

  it('chaque compte a une empreinte argon2id qui accepte le mot de passe de démonstration', async () => {
    for (const membre of await membres()) {
      expect(membre.mot_de_passe_hache?.startsWith('$argon2id$')).toBe(true);
      expect(await verifierMotDePasse(membre.mot_de_passe_hache ?? '', MOT_DE_PASSE)).toBe(true);
    }
  });

  it('le rapport ne contient jamais le mot de passe', async () => {
    const rapport = await ajouterComptesDemo(back, MOT_DE_PASSE);
    expect(JSON.stringify(rapport)).not.toContain(MOT_DE_PASSE);
  });

  it('relance : aucun doublon, et un compte bloqué est débloqué avec le nouveau mot de passe', async () => {
    const admin = ouvrirPool('admin');
    try {
      await admin.query(
        "UPDATE membres SET echecs_connexion = 5, bloque_jusqu_a = now() + interval '15 minutes', mot_de_passe_hache = 'ancien' WHERE email = $1",
        ['lea.martin@verticalsquad.example'],
      );
    } finally {
      await admin.end();
    }

    const rapport = await ajouterComptesDemo(back, 'un-autre-mot-de-passe');
    expect(rapport.ajoutes).toEqual([]);
    expect(rapport.remisANeuf).toHaveLength(6);

    const apres = await membres();
    expect(apres).toHaveLength(6);
    const lea = apres.find((membre) => membre.email === 'lea.martin@verticalsquad.example');
    expect(lea).toMatchObject({ echecs_connexion: 0, bloque_jusqu_a: null });
    expect(await verifierMotDePasse(lea?.mot_de_passe_hache ?? '', 'un-autre-mot-de-passe')).toBe(true);
    expect(await verifierMotDePasse(lea?.mot_de_passe_hache ?? '', MOT_DE_PASSE)).toBe(false);
  });

  it('un compte ajouté à la main avec une autre casse n’est pas dupliqué', async () => {
    const admin = ouvrirPool('admin');
    try {
      await admin.query("UPDATE membres SET email = 'Tom.Dubois@VerticalSquad.example' WHERE email = 'tom.dubois@verticalsquad.example'");
    } finally {
      await admin.end();
    }
    const rapport = await ajouterComptesDemo(back, MOT_DE_PASSE);
    expect(rapport.ajoutes).toEqual([]);
    expect(await membres()).toHaveLength(6);
  });
});
