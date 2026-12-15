/**
 * Outillage commun aux outils MCP : ce dont ils dépendent, la forme de leurs réponses,
 * la vérification du profil et de la personne concernée, et la protection contre les erreurs techniques.
 */
import type { CallToolResult } from '@modelcontextprotocol/server';
import { decrireHoraire, instantBruxelles, type Identite, type Journal, messageDErreur, type Poste } from '@creno/server-kit';
import {
  LIBELLES_CRITERE_METEO,
  LIBELLES_ESPACE,
  LIBELLES_TYPE_CRENEAU,
  type AjouterCreneauParametres,
  type Espace,
  type MeteoAffichee,
  type Profil,
  type TypeCreneau,
} from '@creno/shared';
import type pg from 'pg';
import { DELAI_ANNULATION_HEURES } from '../config/settings.js';
import type { Executeur } from '../db/pool.js';
import * as requetes from '../db/requetes.js';
import type { CreneauLu, MembreLu, ValeursCreneau } from '../db/requetes.js';
import type { RaisonNonAnnulable } from '../rules/annulation.js';
import { verifierCreneauPrevu, type RefusCreneau } from '../rules/creneau.js';
import { commenceDansMoinsDe } from '../rules/delais.js';
import { estExterieur } from '../rules/meteo.js';
import type { SourceMeteo } from '../weather/memoire.js';
import { meteoDesSeances } from '../weather/meteo-seances.js';

/** Ce dont les outils ont besoin. Les tests en fournissent d'autres : base de test, météo simulée. */
export interface Dependances {
  readonly db: pg.Pool;
  readonly meteo: SourceMeteo;
  readonly journal: Journal;
  /** Envoi des e-mails après une écriture : Mailpit dans Docker, le Mailpit de test dans les tests. */
  readonly poste: Poste;
}

/**
 * Réponse d'un outil : les données vérifiées (`structuredContent`) et leur copie en texte,
 * que le back transmettra au modèle entre balises.
 */
export function resultat(donnees: Record<string, unknown>): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(donnees) }], structuredContent: donnees };
}

/** Refus avant toute règle métier : profil interdit, période invalide, erreur technique. */
export function refus(message: string): CallToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

/**
 * Vérifie que le profil du jeton a droit à l'outil. Chaque outil le vérifie lui-même,
 * même si le back ne propose déjà au modèle que les outils de ce profil (SPEC.md, « Outils »).
 * @returns un refus à renvoyer tel quel, ou null si le profil est permis.
 */
export async function verifierProfil(
  outil: string,
  identite: Identite,
  profilsPermis: readonly Profil[],
  dependances: Dependances,
): Promise<CallToolResult | null> {
  if (profilsPermis.includes(identite.profil)) {
    return null;
  }
  await journaliser(dependances, identite, 'refus_garde_fou', { garde: 'profil', outil, profil: identite.profil });
  return refus(`L'outil ${outil} n'est pas permis pour ce profil.`);
}

/**
 * Exécute un outil en le protégeant : une erreur technique (base injoignable…) est écrite au journal,
 * et le modèle reçoit un message court, sans détail technique qu'il pourrait répéter.
 */
export async function proteger(
  outil: string,
  identite: Identite,
  dependances: Dependances,
  travail: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
  try {
    return await travail();
  } catch (erreur) {
    await journaliser(dependances, identite, 'erreur', {
      outil,
      message: messageDErreur(erreur),
    });
    return refus('Erreur technique du serveur d’outils. Réessaie dans un moment.');
  }
}

/**
 * Écrit une ligne au journal. Le serveur d'outils ne connaît pas la conversation (elle n'est pas dans
 * le jeton) : le back journalise de son côté l'appel avec sa conversation.
 * Si le journal lui-même échoue, l'erreur part dans la sortie d'erreur du conteneur : jamais en silence.
 *
 * @param membreId le membre de la ligne : par défaut celui du jeton ; null quand il n'existe pas en base.
 */
export async function journaliser(
  dependances: Dependances,
  identite: Identite,
  type: 'refus_garde_fou' | 'erreur',
  contenu: Record<string, unknown>,
  membreId: number | null = identite.membreId,
): Promise<void> {
  await dependances.journal
    .ecrire({ type, conversationId: null, membreId, contenu })
    .catch((echec: unknown) => console.error('Journal indisponible :', echec));
}

/**
 * Refus quand la personne du jeton n'existe pas, ou que son profil en base n'est plus celui du jeton.
 * Le refus est toujours écrit au journal. Une ligne du journal ne peut désigner qu'un membre existant
 * (clé étrangère) : pour une personne absente de la base, la ligne est écrite sans membre, et
 * l'identifiant du jeton est gardé dans son contenu.
 *
 * @param existe vrai si un membre porte bien l'identifiant du jeton.
 */
async function refuserMembreInconnu(
  outil: string,
  identite: Identite,
  existe: boolean,
  dependances: Dependances,
): Promise<CallToolResult> {
  if (existe) {
    await journaliser(dependances, identite, 'refus_garde_fou', { garde: 'membre_inconnu', outil });
  } else {
    await journaliser(
      dependances,
      identite,
      'refus_garde_fou',
      { garde: 'membre_inconnu', outil, membreIdDuJeton: identite.membreId },
      null,
    );
  }
  return refus('Membre inconnu.');
}

/**
 * La personne qui agit, toujours celle du jeton, et le membre dont les réservations sont concernées :
 * elle-même, ou le membre visé par le responsable.
 */
export type Personnes =
  | { readonly ok: true; readonly acteur: MembreLu; readonly cible: MembreLu; readonly pourUnMembre: boolean }
  | { readonly ok: false; readonly refus: CallToolResult };

/**
 * Lit la personne du jeton et, s'il est donné, le membre visé (SPEC.md, « Outils », décisions du 10 et du 14 décembre 2026).
 *
 * Refus :
 * - personne du jeton inconnue, ou dont le profil en base n'est plus celui du jeton (garde-fou, au journal) ;
 * - membre visé donné par un membre : ce paramètre est réservé au responsable (garde-fou, au journal) ;
 * - membre visé introuvable, ou qui n'a pas le profil membre. Pour ses propres réservations,
 *   le responsable omet le paramètre.
 */
export async function lirePersonnes(
  outil: string,
  identite: Identite,
  membreViseId: number | undefined,
  dependances: Dependances,
): Promise<Personnes> {
  const acteur = await requetes.lireMembre(dependances.db, identite.membreId);
  // Le profil lu en base doit être celui du jeton : un jeton ancien ne donne pas un profil qui a changé.
  if (acteur === undefined || acteur.profil !== identite.profil) {
    return { ok: false, refus: await refuserMembreInconnu(outil, identite, acteur !== undefined, dependances) };
  }
  if (membreViseId === undefined) {
    return { ok: true, acteur, cible: acteur, pourUnMembre: false };
  }
  if (acteur.profil !== 'responsable') {
    await journaliser(dependances, identite, 'refus_garde_fou', { garde: 'membre_vise', outil, membreViseId });
    return { ok: false, refus: refus('Seul le responsable peut agir pour un autre membre.') };
  }
  const cible = await requetes.lireMembre(dependances.db, membreViseId);
  if (cible === undefined || cible.profil !== 'membre') {
    return { ok: false, refus: refus('Ce membre n’existe pas. Pour tes propres réservations, n’indique pas de membre.') };
  }
  return { ok: true, acteur, cible, pourUnMembre: true };
}

/**
 * Vérifie que la personne du jeton est le responsable : d'après le jeton, puis d'après la base, car un jeton
 * ancien ne garde pas un profil qui a changé. Pour les outils réservés au responsable (SPEC.md, « Outils »).
 * Chaque refus est écrit au journal.
 * @returns un refus à renvoyer tel quel, ou null si la personne est bien le responsable.
 */
export async function verifierResponsable(outil: string, identite: Identite, dependances: Dependances): Promise<CallToolResult | null> {
  const interdit = await verifierProfil(outil, identite, ['responsable'], dependances);
  if (interdit !== null) {
    return interdit;
  }
  const personnes = await lirePersonnes(outil, identite, undefined, dependances);
  return personnes.ok ? null : personnes.refus;
}

/** Ce qu'il faut pour décrire une séance en une ligne. */
export interface SeanceADecrire {
  readonly titre: string;
  readonly type: TypeCreneau;
  readonly debut: Date;
  readonly fin: Date;
  readonly site: string;
  readonly espace: Espace;
}

/**
 * Une séance décrite par le code, pour les résumés que la personne confirme :
 * « Grimpe libre du dimanche » (séance libre), dimanche 13 décembre 2026, de 10:00 à 12:00, Liège, salle.
 */
export function decrireSeance(seance: SeanceADecrire): string {
  return (
    `« ${seance.titre} » (${LIBELLES_TYPE_CRENEAU[seance.type].toLowerCase()}), ` +
    `${decrireHoraire(seance.debut, seance.fin)}, ${seance.site}, ${LIBELLES_ESPACE[seance.espace].toLowerCase()}`
  );
}

/**
 * Une ou plusieurs séances, pour un résumé ou un e-mail : une séance sur une ligne, terminée par un point ;
 * plusieurs, une par ligne avec un tiret.
 */
export function listerSeances(seances: readonly SeanceADecrire[]): string {
  return seances.length === 1
    ? `${decrireSeance(seances[0] as SeanceADecrire)}.`
    : seances.map((seance) => `- ${decrireSeance(seance)}`).join('\n');
}

/** Un créneau prêt à écrire : ses valeurs en base, et de quoi le décrire. */
export interface CreneauPret {
  readonly valeurs: ValeursCreneau;
  readonly seance: SeanceADecrire;
}

/**
 * Prépare un créneau à partir de ses champs, puis applique les règles d'un créneau prévu (`rules/creneau.ts`).
 * Le décalage horaire est calculé ici, par le code, jamais par le modèle (SPEC.md, « Outils », décision du
 * 14 décembre 2026). Sert à `ajouter_creneau` et à `modifier_creneau` : un créneau modifié suit les mêmes règles
 * qu'un créneau ajouté. Les champs sont ceux que le responsable donne : jour et heures de Bruxelles.
 *
 * @param reservationsActives 0 pour un ajout ; pour une modification, les réservations actives du créneau.
 * @returns le créneau prêt, ou le premier refus.
 */
export async function preparerCreneau(
  champs: AjouterCreneauParametres,
  db: Executeur,
  instant: Date,
  reservationsActives: number,
): Promise<{ readonly ok: true; readonly pret: CreneauPret } | { readonly ok: false; readonly refus: RefusCreneau }> {
  const lieu = await requetes.lireLieu(db, champs.lieuId);
  if (lieu === undefined) {
    return { ok: false, refus: { raison: 'lieu_introuvable', explication: 'Ce lieu n’existe pas : choisis-en un dans la liste des lieux.' } };
  }
  const valeurs: ValeursCreneau = {
    debut: instantBruxelles(champs.jour, champs.heureDebut),
    fin: instantBruxelles(champs.jour, champs.heureFin),
    type: champs.type,
    titre: champs.titre,
    lieuId: lieu.id,
    niveauRequis: champs.niveauRequis,
    nombrePlaces: champs.nombrePlaces,
  };
  const refus = verifierCreneauPrevu({ ...valeurs, espace: lieu.espace }, instant, reservationsActives);
  if (refus !== null) {
    return { ok: false, refus };
  }
  return { ok: true, pret: { valeurs, seance: { ...valeurs, site: lieu.site, espace: lieu.espace } } };
}

/** Pourquoi une réservation ne peut plus être annulée, en clair (SPEC.md, « Annuler et modifier »). */
export const TEXTES_NON_ANNULABLE: Record<RaisonNonAnnulable, string> = {
  seance_commencee: 'la séance a déjà commencé, elle ne peut plus être annulée',
  delai_depasse: `elle commence dans moins de ${DELAI_ANNULATION_HEURES} h et ne peut plus être annulée`,
};

/**
 * Météo d'une séance qu'on s'apprête à réserver : null pour la salle ; « inconnue » si Open-Meteo ne répond pas,
 * avec une ligne au journal. Appelée seulement à blanc : on ne fait pas attendre une transaction qui tient des verrous.
 */
export async function meteoDeLaSeance(
  creneau: CreneauLu,
  instant: Date,
  identite: Identite,
  dependances: Dependances,
): Promise<MeteoAffichee | null> {
  if (!estExterieur(creneau.espace)) {
    return null;
  }
  const meteo = await meteoDesSeances([creneau], dependances.meteo, instant, (raison, coordonnees) =>
    journaliser(dependances, identite, 'erreur', { source: 'open-meteo', raison, coordonnees }),
  );
  return meteo.get(creneau.id) ?? null;
}

/**
 * Avertissements montrés avant de confirmer une réservation, ou une modification vers cette séance
 * (SPEC.md, « Annuler et modifier » et « Météo dans le chat »).
 * Le responsable n'est jamais tenu par les 24 h (décision du 14 décembre 2026) : il n'en est pas averti.
 */
export function avertissementsReservation(
  creneau: CreneauLu,
  instant: Date,
  meteo: MeteoAffichee | null,
  parLeResponsable: boolean,
): string[] {
  const liste: string[] = [];
  if (!parLeResponsable && commenceDansMoinsDe(creneau.debut, instant, DELAI_ANNULATION_HEURES)) {
    liste.push(
      `Cette séance commence dans moins de ${DELAI_ANNULATION_HEURES} h : une fois confirmée, la réservation ne pourra plus être annulée.`,
    );
  }
  if (meteo?.verdict === 'mauvaise') {
    const critere = meteo.critereEnCause === null ? '' : ` (${LIBELLES_CRITERE_METEO[meteo.critereEnCause].toLowerCase()})`;
    liste.push(`Météo à risque${critere} : la séance pourrait être remplacée par une séance en salle.`);
  }
  if (meteo?.verdict === 'trop_lointaine') {
    // Promesse tenue par l'e-mail que reçoit chaque inscrit quand le responsable modifie ou annule le créneau.
    // Il n'y a pas d'e-mail 24 h avant la séance (étape 4 non construite, décision du 15 décembre 2026).
    liste.push('Trop tôt pour une prévision : la séance peut changer selon la météo. Si elle change, tu recevras un e-mail.');
  }
  if (meteo?.verdict === 'inconnue') {
    liste.push('La météo n’est pas connue pour le moment.');
  }
  return liste;
}
