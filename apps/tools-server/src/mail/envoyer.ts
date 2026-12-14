/**
 * Envoi d'un e-mail au membre, ou à chaque inscrit d'un créneau, après une écriture validée en base
 * (SPEC.md, « Architecture », point 5). Le destinataire est lu dans la table des membres.
 * Les figurants de la démonstration ne reçoivent rien (SPEC.md, « Par e-mail »). Si l'e-mail ne part pas après tous les essais, l'écriture reste
 * faite : l'échec est journalisé et la personne prévenue à l'écran (décision du 14 décembre 2026).
 */
import type { CallToolResult } from '@modelcontextprotocol/server';
import { COMPTES_DEMO, type Identite } from '@creno/server-kit';
import * as requetes from '../db/requetes.js';
import { journaliser, resultat, type Dependances } from '../tools/commun.js';
import type { ModeleCourrier } from './modeles.js';

/** Les sortes d'e-mail de l'étape 2, écrites au journal en cas d'échec. */
export type SorteCourrier =
  | 'reservation'
  | 'modification'
  | 'annulation'
  | 'avis_annulation'
  | 'avis_creneau_modifie'
  | 'avis_creneau_annule';

/** Un e-mail qu'une écriture réussie demande d'envoyer. */
export interface Avis {
  /** Le membre destinataire : la personne du jeton, ou le membre visé par le responsable. */
  readonly membreId: number;
  readonly sorte: SorteCourrier;
  readonly modele: ModeleCourrier;
  /** Message montré à la personne si l'e-mail ne part pas : l'écriture, elle, est bien faite. */
  readonly siEchec: string;
}

/**
 * Messages montrés à l'écran quand l'e-mail n'a pas pu partir (décision du 14 décembre 2026).
 * Tutoiement, comme le bot et les e-mails.
 */
export const TEXTES_ECHEC_EMAIL = {
  reservation:
    'Problème technique : l’e-mail de confirmation n’a pas pu être envoyé, mais ta réservation est bien enregistrée dans tes séances.',
  modification:
    'Problème technique : l’e-mail de confirmation n’a pas pu être envoyé, mais ta modification est bien enregistrée dans tes séances.',
  annulation: (nombre: number): string =>
    `Problème technique : l’e-mail de confirmation n’a pas pu être envoyé, mais ${
      nombre === 1 ? 'ton annulation est bien enregistrée' : 'tes annulations sont bien enregistrées'
    }.`,
  avisAnnulation: (nom: string, nombre: number): string =>
    `Problème technique : l’e-mail d’avis à ${nom} n’a pas pu être envoyé, mais ${
      nombre === 1 ? 'l’annulation est bien enregistrée' : 'les annulations sont bien enregistrées'
    }.`,
  /** Pour le responsable, après la modification ou l'annulation d'un créneau : le nom des inscrits non prévenus. */
  avisInscrits: (noms: readonly string[], ecriture: 'modification' | 'annulation'): string =>
    `Problème technique : l’e-mail d’avis n’a pas pu être envoyé à ${listerNoms(noms)}, mais ${
      ecriture === 'modification' ? 'la modification' : 'l’annulation'
    } est bien enregistrée.`,
} as const;

/** « Léa Martin », « Léa Martin et Tom Dubois », « Léa Martin, Tom Dubois et Zoé Lambert ». */
function listerNoms(noms: readonly string[]): string {
  return noms.length <= 1 ? noms.join('') : `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}`;
}

/** Adresses des figurants de la démonstration : ce ne sont pas de vraies personnes, ils ne reçoivent rien. */
const ADRESSES_FIGURANTS = new Set(COMPTES_DEMO.filter((compte) => compte.figurant).map((compte) => compte.email.toLowerCase()));

/**
 * Envoie l'e-mail au membre. Rend vrai s'il est parti, ou s'il n'avait pas à partir : un figurant ne reçoit rien.
 * Ne lève jamais d'erreur : l'écriture est déjà validée, une panne ici ne doit pas faire croire qu'elle a échoué.
 * Le journal garde la sorte d'e-mail, le destinataire (par son identifiant), le nombre d'essais et le code d'erreur ;
 * jamais l'adresse ni le texte.
 */
export async function envoyerAuMembre(
  dependances: Dependances,
  identite: Identite,
  avis: Pick<Avis, 'membreId' | 'sorte' | 'modele'>,
): Promise<boolean> {
  let echec: Record<string, unknown>;
  try {
    const email = await requetes.emailDuMembre(dependances.db, avis.membreId);
    if (email === undefined) {
      echec = { code: 'membre_introuvable' };
    } else if (ADRESSES_FIGURANTS.has(email.toLowerCase())) {
      return true;
    } else {
      const envoi = await dependances.poste.envoyer({ a: email, ...avis.modele });
      if (envoi.envoye) {
        return true;
      }
      echec = { essais: envoi.essais, code: envoi.code };
    }
  } catch (erreur) {
    // Panne inattendue (base, envoi) : le message aide à comprendre, mais une adresse qu'il contiendrait est masquée.
    const message = erreur instanceof Error ? erreur.message : String(erreur);
    echec = { code: 'erreur_technique', message: message.replace(/\S+@\S+/g, '[adresse masquée]') };
  }
  await journaliser(dependances, identite, 'erreur', {
    source: 'email',
    sorte: avis.sorte,
    destinataireId: avis.membreId,
    ...echec,
  });
  return false;
}

/**
 * Réponse d'un outil après une écriture : envoie l'avis s'il y en a un, puis rend les données.
 * Si l'e-mail ne part pas, le message d'échec s'ajoute aux avertissements, que le back affiche sous le résultat.
 *
 * @param ecriture ce que la transaction a rendu, une fois validée : les données et l'avis à envoyer (aucun après un refus).
 */
export async function repondreApresEcriture<T extends Record<string, unknown> & { avertissements: string[] }>(
  ecriture: { readonly donnees: T; readonly avis: Avis | null },
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const { donnees, avis } = ecriture;
  if (avis !== null && !(await envoyerAuMembre(dependances, identite, avis))) {
    return resultat({ ...donnees, avertissements: [...donnees.avertissements, avis.siEchec] });
  }
  return resultat(donnees);
}

/** L'avis à chaque inscrit d'un créneau modifié ou annulé : un e-mail par personne, à son nom. */
export interface AvisInscrits {
  readonly sorte: 'avis_creneau_modifie' | 'avis_creneau_annule';
  readonly inscrits: readonly { readonly membreId: number; readonly nom: string; readonly modele: ModeleCourrier }[];
  /** Message montré au responsable, avec le nom des inscrits qu'aucun e-mail n'a atteints. */
  readonly siEchec: (noms: readonly string[]) => string;
}

/**
 * Réponse d'un outil après la modification ou l'annulation d'un créneau : prévient chaque inscrit, puis rend les données.
 * Les envois partent en même temps : même avec un serveur d'e-mails en panne, le clic n'attend que la durée
 * des essais d'un seul envoi, quel que soit le nombre d'inscrits (SPEC.md, « Outils »).
 * Si des e-mails ne partent pas, un seul avertissement nomme les inscrits non prévenus.
 */
export async function repondreApresAvisAuxInscrits<T extends Record<string, unknown> & { avertissements: string[] }>(
  ecriture: { readonly donnees: T; readonly avis: AvisInscrits | null },
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const { donnees, avis } = ecriture;
  if (avis === null) {
    return resultat(donnees);
  }
  const partis = await Promise.all(
    avis.inscrits.map((inscrit) =>
      envoyerAuMembre(dependances, identite, { membreId: inscrit.membreId, sorte: avis.sorte, modele: inscrit.modele }),
    ),
  );
  const nonPrevenus = avis.inscrits.filter((_, rang) => !partis[rang]).map((inscrit) => inscrit.nom);
  if (nonPrevenus.length === 0) {
    return resultat(donnees);
  }
  return resultat({ ...donnees, avertissements: [...donnees.avertissements, avis.siEchec(nonPrevenus)] });
}
