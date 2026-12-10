/**
 * Tests du script des créneaux de démonstration, sur la base de test, avec le seul compte creno_tools.
 * Ils vérifient ce qui est réellement écrit : le plan entier, l'atelier rempli par les figurants selon
 * les règles, et une relance sans doublon. SPEC.md, « Créneaux de démonstration ».
 */
import { avancerHorloge, COMPTES_DEMO, figerHorloge, maintenant, retablirHorloge } from '@creno/server-kit';
import { listerCreneauxResultatSchema, reserverResultatSchema } from '@creno/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ajouterCreneauxDemo, SANS_METEO } from '../src/demo/creneaux-demo.js';
import { planDeDemonstration } from '../src/demo/plan-demo.js';
import { listerCreneaux } from '../src/tools/lister-creneaux.js';
import { reserver } from '../src/tools/reserver.js';
import { ouvrirPool, remettreAZero } from './base-de-test.js';
import { MAINTENANT_TEST, ouvrirDependances, reservationsActives } from './donnees-de-test.js';

const SEMAINES = 4;
let { dependances, fermer } = ouvrirDependances(SANS_METEO);
const ids = new Map<string, number>();

/** Ajoute les comptes de démonstration avec le compte administrateur (le back le fait en vrai, avec creno_back). */
async function ajouterComptes(): Promise<void> {
  const admin = ouvrirPool('admin');
  try {
    for (const compte of COMPTES_DEMO) {
      const { rows } = await admin.query<{ id: string }>(
        'INSERT INTO membres (nom, email, profil, niveau) VALUES ($1, $2, $3, $4) RETURNING id',
        [compte.nom, compte.email, compte.profil, compte.niveau],
      );
      ids.set(compte.email, Number(rows[0]?.id));
    }
  } finally {
    await admin.end();
  }
}

/** Requête de lecture avec le compte administrateur. */
async function lire<T extends Record<string, unknown>>(sql: string): Promise<T[]> {
  const admin = ouvrirPool('admin');
  try {
    return (await admin.query<T>(sql)).rows;
  } finally {
    await admin.end();
  }
}

const LEA = 'lea.martin@verticalsquad.example';

beforeAll(async () => {
  await remettreAZero();
  await ajouterComptes();
  figerHorloge(MAINTENANT_TEST);
});

afterAll(async () => {
  retablirHorloge();
  await fermer();
});

describe('créneaux de démonstration', () => {
  it('premier lancement : tout le plan est ajouté, et les deux figurants remplissent l’atelier', async () => {
    const rapport = await ajouterCreneauxDemo(dependances, maintenant(), SEMAINES);
    const plan = planDeDemonstration(maintenant(), SEMAINES);
    expect(rapport).toEqual({
      ajoutes: plan.length,
      dejaPresents: 0,
      figurants: ['Marc Petit : réservé', 'Sophie Renard : réservé'],
    });
    expect(await lire('SELECT id FROM creneaux')).toHaveLength(plan.length);
    expect((await reservationsActives()).map((r) => r.origine)).toEqual(['membre', 'membre']);
  });

  it('lister_creneaux montre l’atelier complet, et la séance de dernière minute', async () => {
    const reponse = await listerCreneaux({}, { membreId: ids.get(LEA) ?? 0, profil: 'membre', origine: 'chat' }, dependances);
    const { creneaux } = listerCreneauxResultatSchema.parse(reponse.structuredContent);
    expect(creneaux.find((c) => c.titre === 'Atelier nœuds et assurage')?.placesRestantes).toBe(0);
    expect(creneaux.find((c) => c.titre === 'Séance de dernière minute')?.debut).toBe('2026-12-12T18:00:00+01:00');
  });

  it('Léa ne peut pas réserver l’atelier : il est complet', async () => {
    const [atelier] = await lire<{ id: string }>("SELECT id FROM creneaux WHERE titre = 'Atelier nœuds et assurage'");
    const reponse = await reserver(
      { creneauId: Number(atelier?.id) },
      { membreId: ids.get(LEA) ?? 0, profil: 'membre', origine: 'chat' },
      dependances,
    );
    expect(reserverResultatSchema.parse(reponse.structuredContent).raisonRefus).toBe('complet');
  });

  it('relance le même jour : rien d’ajouté, aucune réservation en double', async () => {
    const rapport = await ajouterCreneauxDemo(dependances, maintenant(), SEMAINES);
    expect(rapport.ajoutes).toBe(0);
    expect(rapport.dejaPresents).toBe(planDeDemonstration(maintenant(), SEMAINES).length);
    expect(rapport.figurants).toEqual([
      'Marc Petit : non réservé (Vous avez déjà réservé cette séance.)',
      'Sophie Renard : non réservé (Vous avez déjà réservé cette séance.)',
    ]);
    expect(await reservationsActives()).toHaveLength(2);
  });

  it('relance trois jours plus tard : seuls les créneaux absents sont ajoutés, sans aucun doublon', async () => {
    avancerHorloge(3 * 24 * 3_600_000);
    const rapport = await ajouterCreneauxDemo(dependances, maintenant(), SEMAINES);
    expect(rapport.ajoutes).toBeGreaterThan(0);
    expect(rapport.dejaPresents).toBeGreaterThan(0);
    expect(rapport.figurants).toEqual(['Marc Petit : réservé', 'Sophie Renard : réservé']);
    const doublons = await lire(
      'SELECT debut, lieu_id, titre FROM creneaux GROUP BY debut, lieu_id, titre HAVING count(*) > 1',
    );
    expect(doublons).toEqual([]);
    expect(await reservationsActives()).toHaveLength(4);
  });
});

describe('sans les comptes de démonstration', () => {
  it('message clair, qui dit quoi lancer d’abord', async () => {
    // On ferme les connexions avant de recréer la base, puis on en rouvre.
    await fermer();
    await remettreAZero();
    ({ dependances, fermer } = ouvrirDependances(SANS_METEO));
    figerHorloge(MAINTENANT_TEST);
    await expect(ajouterCreneauxDemo(dependances, maintenant(), SEMAINES)).rejects.toThrow(
      /Figurant introuvable : marc\.petit@verticalsquad\.example\. Lancez d'abord le script des comptes/,
    );
  });
});
