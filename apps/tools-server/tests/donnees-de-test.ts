/**
 * Données des tests des outils : une base remise à zéro, quatre personnes et onze créneaux placés
 * autour d'un instant fixe, le samedi 12 décembre 2026 à 9 h (Bruxelles). Chaque créneau illustre un cas
 * de la SPEC : séance complète, dans moins de 24 h, déjà commencée, annulée, trop lointaine…
 */
import { creerJournal, creerPoste, type Poste } from '@creno/server-kit';
import { EMAIL } from '../src/config/settings.js';
import type { Dependances } from '../src/tools/commun.js';
import type { SourceMeteo } from '../src/weather/memoire.js';
import { remettreAZero, ouvrirPool } from './base-de-test.js';
import { viderBoite } from './boite-mail.js';

/** Instant figé des tests des outils. */
export const MAINTENANT_TEST = '2026-12-12T09:00:00+01:00';

const MEMBRES = {
  lea: { nom: 'Léa Martin', email: 'lea@example.org', profil: 'membre', niveau: 'intermediaire' },
  tom: { nom: 'Tom Dubois', email: 'tom@example.org', profil: 'membre', niveau: 'debutant' },
  zoe: { nom: 'Zoé Lambert', email: 'zoe@example.org', profil: 'membre', niveau: 'professionnel' },
  chef: { nom: 'Responsable', email: 'chef@example.org', profil: 'responsable', niveau: null },
} as const;

/** Créneaux : [début, fin, type, titre, site, espace, niveau requis, places, statut]. Heures de Bruxelles, en hiver. */
const CRENEAUX = {
  murCeSoir: ['2026-12-12T18:00', '2026-12-12T20:00', 'libre', 'Mur du samedi soir', 'Liège', 'mur_exterieur', 'debutant', 8, 'ouvert'],
  salleDemain: ['2026-12-13T10:00', '2026-12-13T12:00', 'libre', 'Grimpe libre du dimanche', 'Liège', 'salle', 'debutant', 8, 'ouvert'],
  chevauche: ['2026-12-13T11:00', '2026-12-13T13:00', 'cours', 'Cours technique', 'Namur', 'salle', 'debutant', 8, 'ouvert'],
  touche: ['2026-12-13T12:00', '2026-12-13T14:00', 'libre', 'Séance de midi', 'Namur', 'salle', 'debutant', 8, 'ouvert'],
  falaise: ['2026-12-14T10:00', '2026-12-14T13:00', 'sortie', 'Sortie à Freÿr', 'Rochers de Freÿr', 'falaise', 'intermediaire', 6, 'ouvert'],
  complet: ['2026-12-15T18:00', '2026-12-15T20:00', 'cours', 'Cours complet', 'Namur', 'salle', 'debutant', 1, 'ouvert'],
  pro: ['2026-12-16T18:00', '2026-12-16T20:00', 'cours', 'Cours expert', 'Namur', 'salle', 'professionnel', 8, 'ouvert'],
  annule: ['2026-12-17T18:00', '2026-12-17T20:00', 'cours', 'Cours annulé', 'Liège', 'salle', 'debutant', 8, 'annule'],
  dernierePlace: ['2026-12-18T18:00', '2026-12-18T20:00', 'cours', 'Dernière place', 'Namur', 'salle', 'debutant', 1, 'ouvert'],
  commence: ['2026-12-12T08:00', '2026-12-12T10:00', 'libre', 'Séance du matin', 'Liège', 'salle', 'debutant', 8, 'ouvert'],
  lointain: ['2026-12-28T10:00', '2026-12-28T13:00', 'sortie', 'Sortie à Beez', 'Rochers de Beez', 'falaise', 'debutant', 6, 'ouvert'],
} as const;

export type NomMembre = keyof typeof MEMBRES;
export type NomCreneau = keyof typeof CRENEAUX;

export interface DonneesDeTest {
  readonly membres: Record<NomMembre, number>;
  readonly creneaux: Record<NomCreneau, number>;
}

/**
 * Remet la base de test à zéro, puis ajoute les personnes et les créneaux, avec le compte administrateur.
 * Le « Cours complet » reçoit la réservation de Zoé, qui prend son unique place.
 */
export async function preparerDonnees(): Promise<DonneesDeTest> {
  await remettreAZero();
  await viderBoite();
  const admin = ouvrirPool('admin');
  try {
    const membres = {} as Record<NomMembre, number>;
    for (const [cle, membre] of Object.entries(MEMBRES) as [NomMembre, (typeof MEMBRES)[NomMembre]][]) {
      const { rows } = await admin.query<{ id: string }>(
        'INSERT INTO membres (nom, email, profil, niveau) VALUES ($1, $2, $3, $4) RETURNING id',
        [membre.nom, membre.email, membre.profil, membre.niveau],
      );
      membres[cle] = Number(rows[0]?.id);
    }

    const creneaux = {} as Record<NomCreneau, number>;
    for (const [cle, valeurs] of Object.entries(CRENEAUX) as [NomCreneau, (typeof CRENEAUX)[NomCreneau]][]) {
      const [debut, fin, type, titre, site, espace, niveau, places, statut] = valeurs;
      const { rows } = await admin.query<{ id: string }>(
        `INSERT INTO creneaux (debut, fin, type, titre, lieu_id, niveau_requis, nombre_places, statut)
         SELECT $1, $2, $3, $4, id, $7, $8, $9 FROM lieux WHERE site = $5 AND espace = $6
         RETURNING id`,
        [`${debut}:00+01:00`, `${fin}:00+01:00`, type, titre, site, espace, niveau, places, statut],
      );
      creneaux[cle] = Number(rows[0]?.id);
    }

    await admin.query(
      "INSERT INTO reservations (membre_id, creneau_id, origine, reservee_a) VALUES ($1, $2, 'membre', '2026-12-01T10:00:00+01:00')",
      [membres.zoe, creneaux.complet],
    );
    return { membres, creneaux };
  } finally {
    await admin.end();
  }
}

/** Identité de test, comme le jeton signé la donnerait. */
export function identite(membreId: number, profil: 'membre' | 'responsable', origine: 'chat' | 'page' | 'confirmation' = 'chat') {
  return { membreId, profil, origine } as const;
}

/**
 * Envoi des e-mails des tests : le vrai envoi par SMTP, vers le Mailpit de test (SMTP_HOST et SMTP_PORT,
 * imposés par vitest.config.ts), avec les réglages de settings.ts.
 */
export function posteDeTest(): Poste {
  return creerPoste({ hote: process.env.SMTP_HOST ?? '', port: Number(process.env.SMTP_PORT), ...EMAIL });
}

/**
 * Envoi vers un serveur d'e-mails injoignable (port 9 de la machine, où rien n'écoute) : comme un Mailpit arrêté.
 * Trois essais, sans pause, pour que le test reste rapide.
 */
export function posteEnPanne(): Poste {
  return creerPoste({ hote: '127.0.0.1', port: 9, ...EMAIL, pauseMs: 0 });
}

/**
 * Dépendances des outils pour les tests : le compte creno_tools sur la base de test, le vrai journal,
 * la source de météo fournie, et l'envoi vers le Mailpit de test (ou celui donné). Appeler `fermer` après les tests.
 */
export function ouvrirDependances(
  meteo: SourceMeteo,
  poste: Poste = posteDeTest(),
): { dependances: Dependances; fermer: () => Promise<void> } {
  const db = ouvrirPool('tools');
  return {
    dependances: { db, meteo, journal: creerJournal(db, []), poste },
    fermer: () => db.end(),
  };
}

/** Lignes du journal d'un type donné, lues avec le compte administrateur. */
export async function lignesDuJournal(type: string): Promise<Record<string, unknown>[]> {
  const admin = ouvrirPool('admin');
  try {
    const { rows } = await admin.query<{ contenu: Record<string, unknown> }>(
      'SELECT contenu FROM journal WHERE type_evenement = $1 ORDER BY id',
      [type],
    );
    return rows.map((ligne) => ligne.contenu);
  } finally {
    await admin.end();
  }
}

/** Réservations actives, lues avec le compte administrateur : ce qui est réellement écrit. */
export async function reservationsActives(): Promise<{ membre_id: string; creneau_id: string; origine: string; reservee_a: Date }[]> {
  const admin = ouvrirPool('admin');
  try {
    const { rows } = await admin.query<{ membre_id: string; creneau_id: string; origine: string; reservee_a: Date }>(
      "SELECT membre_id, creneau_id, origine, reservee_a FROM reservations WHERE statut = 'active' ORDER BY id",
    );
    return rows;
  } finally {
    await admin.end();
  }
}

/**
 * Ajoute une réservation active, avec le compte administrateur, sans passer par les règles :
 * de quoi placer une réservation dans moins de 24 h, sur une séance commencée, ou d'office.
 * @returns son identifiant.
 */
export async function ajouterReservationDeTest(
  membreId: number,
  creneauId: number,
  origine: 'membre' | 'office' = 'membre',
): Promise<number> {
  const admin = ouvrirPool('admin');
  try {
    const { rows } = await admin.query<{ id: string }>(
      "INSERT INTO reservations (membre_id, creneau_id, origine, reservee_a) VALUES ($1, $2, $3, '2026-12-01T10:00:00+01:00') RETURNING id",
      [membreId, creneauId, origine],
    );
    return Number(rows[0]?.id);
  } finally {
    await admin.end();
  }
}

/** Statut de chaque réservation demandée, lu avec le compte administrateur. Une ligne absente donnerait `undefined`. */
export async function statutsDesReservations(ids: readonly number[]): Promise<(string | undefined)[]> {
  const admin = ouvrirPool('admin');
  try {
    const { rows } = await admin.query<{ id: string; statut: string }>(
      'SELECT id, statut FROM reservations WHERE id = ANY($1::bigint[])',
      [ids],
    );
    return ids.map((id) => rows.find((ligne) => ligne.id === String(id))?.statut);
  } finally {
    await admin.end();
  }
}

/** Numéro d'un lieu de la migration `003_lieux.sql`, lu avec le compte administrateur. */
export async function idLieuDeTest(site: string, espace: string): Promise<number> {
  const admin = ouvrirPool('admin');
  try {
    const { rows } = await admin.query<{ id: string }>('SELECT id FROM lieux WHERE site = $1 AND espace = $2', [site, espace]);
    return Number(rows[0]?.id);
  } finally {
    await admin.end();
  }
}

/** Un créneau tel qu'il est écrit en base, lu avec le compte administrateur ; `undefined` s'il n'existe pas. */
export async function creneauEnBase(id: number): Promise<
  | { titre: string; type: string; lieu_id: string; debut: Date; fin: Date; niveau_requis: string; nombre_places: number; statut: string }
  | undefined
> {
  const admin = ouvrirPool('admin');
  try {
    const { rows } = await admin.query(
      'SELECT titre, type, lieu_id, debut, fin, niveau_requis, nombre_places, statut FROM creneaux WHERE id = $1',
      [id],
    );
    return rows[0];
  } finally {
    await admin.end();
  }
}

/** Nombre de lignes d'une table, lu avec le compte administrateur : il ne baisse jamais, rien n'est supprimé. */
export async function nombreDeLignes(table: 'creneaux' | 'reservations'): Promise<number> {
  const admin = ouvrirPool('admin');
  try {
    const { rows } = await admin.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`);
    return rows[0]?.n ?? 0;
  } finally {
    await admin.end();
  }
}

/** Ajoute un membre, avec le compte administrateur : par exemple un figurant de la démonstration. @returns son numéro. */
export async function ajouterMembreDeTest(nom: string, email: string, niveau: 'debutant' | 'intermediaire' | 'professionnel'): Promise<number> {
  const admin = ouvrirPool('admin');
  try {
    const { rows } = await admin.query<{ id: string }>(
      "INSERT INTO membres (nom, email, profil, niveau) VALUES ($1, $2, 'membre', $3) RETURNING id",
      [nom, email, niveau],
    );
    return Number(rows[0]?.id);
  } finally {
    await admin.end();
  }
}
