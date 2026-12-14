/**
 * Requêtes écrites à l'avance du serveur d'outils (SPEC.md, « Outils et périmètre de chaque outil »).
 * Toutes sont paramétrées ($1, $2…) : aucune valeur venue du modèle n'est collée dans le texte SQL.
 * Aucune ne calcule de règle métier : elles lisent et écrivent, les règles vivent dans src/rules.
 */
import {
  espaceSchema,
  niveauSchema,
  origineReservationSchema,
  profilSchema,
  statutCreneauSchema,
  typeCreneauSchema,
  type Espace,
  type Niveau,
  type OrigineReservation,
  type Profil,
  type StatutCreneau,
  type TypeCreneau,
} from '@creno/shared';
import type pg from 'pg';
import type { Executeur } from './pool.js';

/** Un créneau lu en base, avec son lieu et son nombre de réservations actives. */
export interface CreneauLu {
  readonly id: number;
  readonly debut: Date;
  readonly fin: Date;
  readonly type: TypeCreneau;
  readonly titre: string;
  readonly niveauRequis: Niveau;
  readonly nombrePlaces: number;
  readonly statut: StatutCreneau;
  readonly lieuId: number;
  readonly site: string;
  readonly espace: Espace;
  readonly latitude: number;
  readonly longitude: number;
  readonly reservationsActives: number;
}

/** Ligne brute renvoyée par PostgreSQL : les identifiants (bigint) et les coordonnées (numeric) arrivent en texte. */
interface LigneCreneau {
  id: string;
  debut: Date;
  fin: Date;
  type: string;
  titre: string;
  niveau_requis: string;
  nombre_places: number;
  statut: string;
  lieu_id: string;
  site: string;
  espace: string;
  latitude: string;
  longitude: string;
  reservations_actives: number;
}

const SELECTION_CRENEAU = `
  SELECT c.id, c.debut, c.fin, c.type, c.titre, c.niveau_requis, c.nombre_places, c.statut,
         c.lieu_id, l.site, l.espace, l.latitude, l.longitude,
         (SELECT count(*) FROM reservations r
           WHERE r.creneau_id = c.id AND r.statut = 'active')::int AS reservations_actives
    FROM creneaux c
    JOIN lieux l ON l.id = c.lieu_id`;

/** Convertit une ligne brute. Les valeurs fermées sont revérifiées : une valeur inconnue fait échouer la lecture. */
function versCreneau(ligne: LigneCreneau): CreneauLu {
  return {
    id: Number(ligne.id),
    debut: ligne.debut,
    fin: ligne.fin,
    type: typeCreneauSchema.parse(ligne.type),
    titre: ligne.titre,
    niveauRequis: niveauSchema.parse(ligne.niveau_requis),
    nombrePlaces: ligne.nombre_places,
    statut: statutCreneauSchema.parse(ligne.statut),
    lieuId: Number(ligne.lieu_id),
    site: ligne.site,
    espace: espaceSchema.parse(ligne.espace),
    latitude: Number(ligne.latitude),
    longitude: Number(ligne.longitude),
    reservationsActives: ligne.reservations_actives,
  };
}

/**
 * Créneaux qui commencent après `apres` et dans la période [debut, fin[, dans l'ordre chronologique.
 * @param avecAnnules vrai pour le responsable, qui voit aussi les créneaux annulés ; faux pour un membre.
 */
export async function listerCreneaux(
  db: Executeur,
  filtre: { apres: Date; debut: Date; fin: Date; avecAnnules: boolean },
): Promise<CreneauLu[]> {
  const { rows } = await db.query<LigneCreneau>(
    `${SELECTION_CRENEAU}
      WHERE c.debut > $1 AND c.debut >= $2 AND c.debut < $3
        AND ($4 OR c.statut = 'ouvert')
      ORDER BY c.debut, c.id`,
    [filtre.apres, filtre.debut, filtre.fin, filtre.avecAnnules],
  );
  return rows.map(versCreneau);
}

/** Un créneau par son identifiant, ou `undefined` s'il n'existe pas. */
export async function lireCreneau(db: Executeur, id: number): Promise<CreneauLu | undefined> {
  const { rows } = await db.query<LigneCreneau>(`${SELECTION_CRENEAU} WHERE c.id = $1`, [id]);
  const ligne = rows[0];
  return ligne === undefined ? undefined : versCreneau(ligne);
}

/**
 * Verrouille la ligne d'un créneau jusqu'à la fin de la transaction.
 *
 * Deux confirmations sur la même séance passent ainsi l'une après l'autre : la seconde attend,
 * puis compte les places en voyant la réservation de la première. Le verrou est pris dans une
 * requête à part, avant la lecture : une lecture faite dans la même requête que l'attente
 * pourrait compter les places avec une photo de la base prise avant la première réservation.
 */
export async function verrouillerCreneau(client: pg.PoolClient, id: number): Promise<void> {
  await client.query('SELECT id FROM creneaux WHERE id = $1 FOR UPDATE', [id]);
}

/**
 * Verrouille un membre jusqu'à la fin de la transaction, sans toucher à sa ligne (le compte creno_tools
 * ne peut pas modifier la table des membres). Deux confirmations du même membre passent l'une après
 * l'autre : la seconde voit la première avant de chercher un chevauchement.
 */
export async function verrouillerMembre(client: pg.PoolClient, membreId: number): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock($1)', [membreId]);
}

/** Ce que le serveur d'outils sait d'un membre : jamais le mot de passe ni l'e-mail ici. */
export interface MembreLu {
  readonly id: number;
  readonly nom: string;
  readonly profil: Profil;
  readonly niveau: Niveau | null;
}

/** Un membre par son identifiant, ou `undefined`. */
export async function lireMembre(db: Executeur, id: number): Promise<MembreLu | undefined> {
  const { rows } = await db.query<{ id: string; nom: string; profil: string; niveau: string | null }>(
    'SELECT id, nom, profil, niveau FROM membres WHERE id = $1',
    [id],
  );
  const ligne = rows[0];
  if (ligne === undefined) {
    return undefined;
  }
  return {
    id: Number(ligne.id),
    nom: ligne.nom,
    profil: profilSchema.parse(ligne.profil),
    niveau: ligne.niveau === null ? null : niveauSchema.parse(ligne.niveau),
  };
}

/**
 * L'adresse e-mail d'un membre, ou `undefined`. Lue seulement pour envoyer un e-mail fixé par le code :
 * le destinataire vient de la base, jamais du modèle (SPEC.md, « Par e-mail »). Elle ne sort pas du serveur d'outils.
 */
export async function emailDuMembre(db: Executeur, id: number): Promise<string | undefined> {
  const { rows } = await db.query<{ email: string }>('SELECT email FROM membres WHERE id = $1', [id]);
  return rows[0]?.email;
}

/** Une séance réservée par un membre, pour chercher un chevauchement. */
export interface SeanceReservee {
  readonly creneauId: number;
  readonly titre: string;
  readonly debut: Date;
  readonly fin: Date;
}

/** Séances que le membre a réservées et qui sont encore actives. */
export async function seancesReservees(db: Executeur, membreId: number): Promise<SeanceReservee[]> {
  const { rows } = await db.query<{ id: string; titre: string; debut: Date; fin: Date }>(
    `SELECT c.id, c.titre, c.debut, c.fin
       FROM reservations r
       JOIN creneaux c ON c.id = r.creneau_id
      WHERE r.membre_id = $1 AND r.statut = 'active'
      ORDER BY c.debut`,
    [membreId],
  );
  return rows.map((ligne) => ({ creneauId: Number(ligne.id), titre: ligne.titre, debut: ligne.debut, fin: ligne.fin }));
}

/**
 * Ajoute une réservation active. L'heure de réservation est fournie par le code (horloge) :
 * elle sert à la règle « réservation prise à moins de 24 h : non annulable ».
 * @returns l'identifiant de la réservation.
 */
export async function ajouterReservation(
  client: pg.PoolClient,
  reservation: { membreId: number; creneauId: number; origine: OrigineReservation; reserveeA: Date },
): Promise<number> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO reservations (membre_id, creneau_id, origine, reservee_a)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [reservation.membreId, reservation.creneauId, reservation.origine, reservation.reserveeA],
  );
  return Number(rows[0]?.id);
}

/** Une réservation active, avec la séance qu'elle concerne. */
export interface ReservationLue {
  readonly id: number;
  readonly creneauId: number;
  readonly titre: string;
  readonly type: TypeCreneau;
  readonly debut: Date;
  readonly fin: Date;
  readonly site: string;
  readonly espace: Espace;
  readonly origine: OrigineReservation;
}

/**
 * Réservations actives d'un membre, dans l'ordre chronologique. Les séances déjà commencées sont comprises :
 * les écarter est une règle métier (« séance commencée »), appliquée par l'outil avec l'instant de l'horloge.
 */
export async function reservationsActivesDuMembre(db: Executeur, membreId: number): Promise<ReservationLue[]> {
  const { rows } = await db.query<{
    id: string;
    creneau_id: string;
    titre: string;
    type: string;
    debut: Date;
    fin: Date;
    site: string;
    espace: string;
    origine: string;
  }>(
    `SELECT r.id, r.creneau_id, c.titre, c.type, c.debut, c.fin, l.site, l.espace, r.origine
       FROM reservations r
       JOIN creneaux c ON c.id = r.creneau_id
       JOIN lieux l ON l.id = c.lieu_id
      WHERE r.membre_id = $1 AND r.statut = 'active'
      ORDER BY c.debut, r.id`,
    [membreId],
  );
  return rows.map((ligne) => ({
    id: Number(ligne.id),
    creneauId: Number(ligne.creneau_id),
    titre: ligne.titre,
    type: typeCreneauSchema.parse(ligne.type),
    debut: ligne.debut,
    fin: ligne.fin,
    site: ligne.site,
    espace: espaceSchema.parse(ligne.espace),
    origine: origineReservationSchema.parse(ligne.origine),
  }));
}

/**
 * Passe à « annulée » des réservations encore actives d'un membre. Rien n'est supprimé : la ligne reste,
 * et la place se libère aussitôt, puisque les places restantes ne comptent que les réservations actives.
 * Le membre est repris dans la condition : une réservation d'un autre membre n'est jamais touchée,
 * même si l'outil se trompait d'identifiant.
 * @returns les identifiants réellement annulés.
 */
export async function annulerReservations(client: pg.PoolClient, membreId: number, ids: readonly number[]): Promise<number[]> {
  const { rows } = await client.query<{ id: string }>(
    `UPDATE reservations SET statut = 'annulee'
      WHERE membre_id = $1 AND id = ANY($2::bigint[]) AND statut = 'active'
      RETURNING id`,
    [membreId, ids],
  );
  return rows.map((ligne) => Number(ligne.id)).sort((a, b) => a - b);
}

/** Identifiant d'un lieu par son site et son espace ; `undefined` s'il n'existe pas. */
export async function idLieu(db: Executeur, site: string, espace: Espace): Promise<number | undefined> {
  const { rows } = await db.query<{ id: string }>('SELECT id FROM lieux WHERE site = $1 AND espace = $2', [site, espace]);
  const ligne = rows[0];
  return ligne === undefined ? undefined : Number(ligne.id);
}

/**
 * Identifiant d'un créneau identique déjà présent : même début, même lieu, même titre.
 * Sert au script de démonstration, pour ne pas ajouter deux fois le même créneau à la relance.
 */
export async function idCreneauIdentique(
  db: Executeur,
  creneau: { debut: Date; lieuId: number; titre: string },
): Promise<number | undefined> {
  const { rows } = await db.query<{ id: string }>(
    'SELECT id FROM creneaux WHERE debut = $1 AND lieu_id = $2 AND titre = $3 ORDER BY id LIMIT 1',
    [creneau.debut, creneau.lieuId, creneau.titre],
  );
  const ligne = rows[0];
  return ligne === undefined ? undefined : Number(ligne.id);
}

/** Ajoute un créneau ouvert. @returns son identifiant. */
export async function ajouterCreneau(
  client: pg.PoolClient,
  creneau: {
    debut: Date;
    fin: Date;
    type: TypeCreneau;
    titre: string;
    lieuId: number;
    niveauRequis: Niveau;
    nombrePlaces: number;
  },
): Promise<number> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO creneaux (debut, fin, type, titre, lieu_id, niveau_requis, nombre_places)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [creneau.debut, creneau.fin, creneau.type, creneau.titre, creneau.lieuId, creneau.niveauRequis, creneau.nombrePlaces],
  );
  return Number(rows[0]?.id);
}

/**
 * Identifiant d'un membre par son e-mail, sans tenir compte des majuscules ; `undefined` s'il n'existe pas.
 * Sert au script de démonstration, pour retrouver les figurants. Le compte creno_tools lit l'e-mail, jamais le mot de passe.
 */
export async function idMembreParEmail(db: Executeur, email: string): Promise<number | undefined> {
  const { rows } = await db.query<{ id: string }>('SELECT id FROM membres WHERE lower(email) = lower($1)', [email]);
  const ligne = rows[0];
  return ligne === undefined ? undefined : Number(ligne.id);
}

/** Un lieu du club. */
export interface LieuLu {
  readonly id: number;
  readonly site: string;
  readonly espace: Espace;
}

/** Tous les lieux, par site puis par espace. Le responsable choisit dans cette liste : il n'ajoute pas de lieu. */
export async function listerLieux(db: Executeur): Promise<LieuLu[]> {
  const { rows } = await db.query<{ id: string; site: string; espace: string }>(
    'SELECT id, site, espace FROM lieux ORDER BY site, espace, id',
  );
  return rows.map((ligne) => ({ id: Number(ligne.id), site: ligne.site, espace: espaceSchema.parse(ligne.espace) }));
}

/** Un membre dans une liste : numéro, nom et niveau. Ni l'e-mail ni le profil ne sortent d'ici. */
export interface MembreListeLu {
  readonly id: number;
  readonly nom: string;
  readonly niveau: Niveau | null;
}

/**
 * Les comptes de profil membre, par ordre alphabétique : le responsable n'en fait pas partie.
 * Un membre a toujours un niveau (contrainte de la table) : il est donc lu sans valeur vide.
 */
export async function listerMembres(db: Executeur): Promise<(MembreListeLu & { readonly niveau: Niveau })[]> {
  const { rows } = await db.query<{ id: string; nom: string; niveau: string }>(
    "SELECT id, nom, niveau FROM membres WHERE profil = 'membre' ORDER BY nom, id",
  );
  return rows.map((ligne) => ({ id: Number(ligne.id), nom: ligne.nom, niveau: niveauSchema.parse(ligne.niveau) }));
}

/** Les personnes qui ont une réservation active sur ce créneau, par ordre alphabétique. */
export async function inscritsDuCreneau(db: Executeur, creneauId: number): Promise<MembreListeLu[]> {
  const { rows } = await db.query<{ id: string; nom: string; niveau: string | null }>(
    `SELECT m.id, m.nom, m.niveau
       FROM reservations r JOIN membres m ON m.id = r.membre_id
      WHERE r.creneau_id = $1 AND r.statut = 'active'
      ORDER BY m.nom, m.id`,
    [creneauId],
  );
  return rows.map((ligne) => ({
    id: Number(ligne.id),
    nom: ligne.nom,
    niveau: ligne.niveau === null ? null : niveauSchema.parse(ligne.niveau),
  }));
}

/** Un lieu par son identifiant, ou `undefined` s'il n'existe pas. */
export async function lireLieu(db: Executeur, id: number): Promise<LieuLu | undefined> {
  const { rows } = await db.query<{ id: string; site: string; espace: string }>('SELECT id, site, espace FROM lieux WHERE id = $1', [id]);
  const ligne = rows[0];
  return ligne === undefined ? undefined : { id: Number(ligne.id), site: ligne.site, espace: espaceSchema.parse(ligne.espace) };
}

/** Les valeurs d'un créneau qu'un ajout ou une modification écrit. */
export interface ValeursCreneau {
  readonly debut: Date;
  readonly fin: Date;
  readonly type: TypeCreneau;
  readonly titre: string;
  readonly lieuId: number;
  readonly niveauRequis: Niveau;
  readonly nombrePlaces: number;
}

/**
 * Remplace les valeurs d'un créneau encore ouvert. Les réservations ne sont pas touchées.
 * @returns vrai si le créneau a été modifié ; faux s'il n'est plus ouvert.
 */
export async function modifierCreneau(client: pg.PoolClient, id: number, valeurs: ValeursCreneau): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE creneaux
        SET debut = $2, fin = $3, type = $4, titre = $5, lieu_id = $6, niveau_requis = $7, nombre_places = $8
      WHERE id = $1 AND statut = 'ouvert'`,
    [id, valeurs.debut, valeurs.fin, valeurs.type, valeurs.titre, valeurs.lieuId, valeurs.niveauRequis, valeurs.nombrePlaces],
  );
  return rowCount === 1;
}

/**
 * Annule un créneau encore ouvert, puis toutes ses réservations actives : rien n'est supprimé, seuls les statuts changent.
 * À appeler dans une transaction : les deux changements vont ensemble.
 * @returns faux si le créneau n'était plus ouvert (rien n'est changé), sinon les membres dont la réservation est annulée.
 */
export async function annulerCreneau(client: pg.PoolClient, id: number): Promise<number[] | false> {
  const creneau = await client.query("UPDATE creneaux SET statut = 'annule' WHERE id = $1 AND statut = 'ouvert'", [id]);
  if (creneau.rowCount !== 1) {
    return false;
  }
  const { rows } = await client.query<{ membre_id: string }>(
    "UPDATE reservations SET statut = 'annulee' WHERE creneau_id = $1 AND statut = 'active' RETURNING membre_id",
    [id],
  );
  return rows.map((ligne) => Number(ligne.membre_id));
}
