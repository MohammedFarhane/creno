/**
 * Tests de sécurité à 100 % sur la vraie base de test : ce que chaque compte peut faire, et surtout
 * ce que la base lui refuse. Aucun appel au modèle.
 * SPEC.md, « Ce que le code garantit : 100 % » et « Garde-fous retenus », Deux comptes PostgreSQL.
 */
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { creerJournal, figerHorloge, retablirHorloge } from '@creno/server-kit';
import { ouvrirPool } from '../base-de-test.js';

/** Code d'erreur PostgreSQL « droits insuffisants ». */
const DROITS_INSUFFISANTS = '42501';
/** Code d'erreur PostgreSQL « valeur en double » (contrainte d'unicité). */
const DOUBLON = '23505';

const TABLES = [
  'membres',
  'lieux',
  'creneaux',
  'reservations',
  'sessions',
  'actions_en_attente',
  'journal',
  'migrations_appliquees',
] as const;

let admin: pg.Pool;
let back: pg.Pool;
let tools: pg.Pool;
let membreId: number;
let creneauId: number;

/** Vérifie que la base refuse la requête pour droits insuffisants. */
async function refusee(pool: pg.Pool, sql: string, valeurs: unknown[] = []): Promise<void> {
  await expect(pool.query(sql, valeurs)).rejects.toMatchObject({ code: DROITS_INSUFFISANTS });
}

beforeAll(async () => {
  admin = ouvrirPool('admin');
  back = ouvrirPool('back');
  tools = ouvrirPool('tools');

  const membre = await admin.query<{ id: string }>(
    `INSERT INTO membres (nom, email, profil, niveau, mot_de_passe_hache, jeton_activation_hache)
     VALUES ('Léa Test', 'lea.droits@example.org', 'membre', 'intermediaire', '$argon2id$faux', 'jeton-faux')
     RETURNING id`,
  );
  membreId = Number(membre.rows[0]!.id);

  const creneau = await admin.query<{ id: string }>(
    `INSERT INTO creneaux (debut, fin, type, titre, lieu_id, niveau_requis, nombre_places)
     SELECT '2026-12-20T10:00:00+01:00', '2026-12-20T12:00:00+01:00', 'libre', 'Séance de test',
            id, 'debutant', 8
     FROM lieux WHERE site = 'Liège' AND espace = 'salle'
     RETURNING id`,
  );
  creneauId = Number(creneau.rows[0]!.id);
});

afterAll(async () => {
  retablirHorloge();
  await Promise.all([admin.end(), back.end(), tools.end()]);
});

describe('migrations', () => {
  it('créent toutes les tables de l’étape 1', async () => {
    const { rows } = await admin.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    );
    expect(rows.map((ligne) => ligne.table_name)).toEqual([...TABLES].sort());
  });

  it('ajoutent les sept lieux de la SPEC, deux espaces par site urbain avec les mêmes coordonnées', async () => {
    const { rows } = await admin.query<{ site: string; espace: string; latitude: string; longitude: string }>(
      'SELECT site, espace, latitude, longitude FROM lieux ORDER BY site, espace',
    );
    expect(rows.map((lieu) => `${lieu.site} / ${lieu.espace}`)).toEqual([
      'Les Grands Malades / falaise',
      'Liège / mur_exterieur',
      'Liège / salle',
      'Namur / mur_exterieur',
      'Namur / salle',
      'Rochers de Beez / falaise',
      'Rochers de Freÿr / falaise',
    ]);
    for (const site of ['Liège', 'Namur']) {
      const espaces = rows.filter((lieu) => lieu.site === site);
      expect(new Set(espaces.map((lieu) => `${lieu.latitude},${lieu.longitude}`)).size).toBe(1);
    }
  });

  it('refusent un membre sans niveau et un responsable avec un niveau', async () => {
    await expect(
      admin.query("INSERT INTO membres (nom, email, profil) VALUES ('Sans niveau', 'x1@example.org', 'membre')"),
    ).rejects.toThrow('membres_niveau_selon_profil');
    await expect(
      admin.query(
        "INSERT INTO membres (nom, email, profil, niveau) VALUES ('Chef', 'x2@example.org', 'responsable', 'debutant')",
      ),
    ).rejects.toThrow('membres_niveau_selon_profil');
  });
});

describe('compte du back', () => {
  it('lit et modifie les membres', async () => {
    const { rows } = await back.query('SELECT nom, mot_de_passe_hache FROM membres WHERE id = $1', [membreId]);
    expect(rows[0]).toMatchObject({ nom: 'Léa Test' });
    await back.query('UPDATE membres SET echecs_connexion = 1 WHERE id = $1', [membreId]);
  });

  it('n’a aucun accès aux créneaux, aux réservations ni aux lieux', async () => {
    await refusee(back, 'SELECT id FROM creneaux');
    await refusee(back, 'SELECT id FROM reservations');
    await refusee(back, 'SELECT id FROM lieux');
  });

  it('ne peut pas écrire une réservation (porte unique)', async () => {
    await refusee(
      back,
      `INSERT INTO reservations (membre_id, creneau_id, origine, reservee_a)
       VALUES ($1, $2, 'membre', '2026-12-12T10:00:00+01:00')`,
      [membreId, creneauId],
    );
  });
});

describe('compte du serveur d’outils', () => {
  it('lit le nom, l’e-mail, le profil et le niveau des membres', async () => {
    const { rows } = await tools.query('SELECT id, nom, email, profil, niveau FROM membres WHERE id = $1', [
      membreId,
    ]);
    expect(rows[0]).toMatchObject({ nom: 'Léa Test', niveau: 'intermediaire' });
  });

  it('ne peut lire ni le mot de passe ni le jeton d’activation', async () => {
    await refusee(tools, 'SELECT mot_de_passe_hache FROM membres');
    await refusee(tools, 'SELECT jeton_activation_hache FROM membres');
    await refusee(tools, 'SELECT * FROM membres');
  });

  it('ne peut ni ajouter ni modifier un membre', async () => {
    await refusee(tools, "UPDATE membres SET niveau = 'professionnel' WHERE id = $1", [membreId]);
    await refusee(
      tools,
      "INSERT INTO membres (nom, email, profil, niveau) VALUES ('Intrus', 'intrus@example.org', 'membre', 'debutant')",
    );
  });

  it('n’a aucun accès aux sessions ni aux actions en attente', async () => {
    await refusee(tools, 'SELECT id FROM sessions');
    await refusee(tools, 'SELECT id FROM actions_en_attente');
  });

  it('ajoute une réservation, mais pas deux réservations actives au même créneau', async () => {
    const valeurs = [membreId, creneauId];
    const ajout = `INSERT INTO reservations (membre_id, creneau_id, origine, reservee_a)
                   VALUES ($1, $2, 'membre', '2026-12-12T10:00:00+01:00')`;
    await tools.query(ajout, valeurs);
    await expect(tools.query(ajout, valeurs)).rejects.toMatchObject({ code: DOUBLON });
  });

  it('annule une réservation en changeant son statut', async () => {
    await tools.query(
      "UPDATE reservations SET statut = 'annulee' WHERE membre_id = $1 AND creneau_id = $2",
      [membreId, creneauId],
    );
  });
});

describe('aucune suppression en base', () => {
  for (const [nom, pool] of [
    ['back', () => back],
    ['serveur d’outils', () => tools],
  ] as const) {
    it(`le compte du ${nom} ne peut supprimer aucune ligne`, async () => {
      for (const table of TABLES) {
        await refusee(pool(), `DELETE FROM ${table}`);
      }
    });

    it(`le compte du ${nom} ne peut ni vider ni détruire une table`, async () => {
      for (const table of TABLES) {
        await refusee(pool(), `TRUNCATE ${table}`);
        await refusee(pool(), `DROP TABLE ${table}`);
      }
    });

    it(`le compte du ${nom} ne peut ni créer une table ni modifier la structure`, async () => {
      await refusee(pool(), 'CREATE TABLE intrus (id int)');
      await refusee(pool(), 'ALTER TABLE journal ADD COLUMN intrus int');
    });
  }
});

describe('journal', () => {
  it('chaque compte peut ajouter et lire des lignes, jamais les modifier', async () => {
    for (const pool of [back, tools]) {
      await pool.query(
        `INSERT INTO journal (horodatage, type_evenement, contenu)
         VALUES ('2026-12-12T10:00:00+01:00', 'erreur', '{"message": "test"}')`,
      );
      const { rows } = await pool.query('SELECT count(*)::int AS lignes FROM journal');
      expect(rows[0].lignes).toBeGreaterThan(0);
      await refusee(pool, "UPDATE journal SET contenu = '{}'");
    }
  });

  it('reçoit les lignes du journal de server-kit, secrets masqués', async () => {
    figerHorloge('2026-12-12T10:00:00+01:00');
    const secret = process.env.TOKEN_SECRET ?? 'secret-de-repli-assez-long-0123456789';
    const journal = creerJournal(tools, [secret]);
    await journal.ecrire({
      type: 'appel_outil',
      conversationId: '3b1f0c2e-8a4d-4f5e-9c6b-2d7e8f9a0b1c',
      membreId,
      contenu: { outil: 'lister_creneaux', motDePasse: 'Grimpe-2026!', note: `fuite ${secret}` },
    });

    const { rows } = await tools.query<{ horodatage: Date; contenu: Record<string, unknown> }>(
      "SELECT horodatage, contenu FROM journal WHERE type_evenement = 'appel_outil'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.horodatage.toISOString()).toBe('2026-12-12T09:00:00.000Z');
    expect(rows[0]!.contenu).toEqual({
      outil: 'lister_creneaux',
      motDePasse: '[masqué]',
      note: 'fuite [masqué]',
    });
  });
});

describe('comptes de l’application', () => {
  it('ne sont ni administrateurs ni autorisés à créer des bases ou des comptes', async () => {
    const { rows } = await admin.query(
      "SELECT rolname, rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname LIKE 'creno_%' ORDER BY rolname",
    );
    expect(rows).toEqual([
      { rolname: 'creno_back', rolsuper: false, rolcreatedb: false, rolcreaterole: false },
      { rolname: 'creno_tools', rolsuper: false, rolcreatedb: false, rolcreaterole: false },
    ]);
  });
});
