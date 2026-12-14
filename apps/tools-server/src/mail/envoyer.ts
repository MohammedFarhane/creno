/**
 * Envoi d'un e-mail au membre après une écriture validée en base (SPEC.md, « Architecture », point 5).
 * Le destinataire est lu dans la table des membres. Si l'e-mail ne part pas après tous les essais, l'écriture reste
 * faite : l'échec est journalisé et la personne prévenue à l'écran (décision du 14 décembre 2026).
 */
import type { CallToolResult } from '@modelcontextprotocol/server';
import type { Identite } from '@creno/server-kit';
import * as requetes from '../db/requetes.js';
import { journaliser, resultat, type Dependances } from '../tools/commun.js';
import type { ModeleCourrier } from './modeles.js';

/** Les sortes d'e-mail de l'étape 2, écrites au journal en cas d'échec. */
export type SorteCourrier = 'reservation' | 'modification' | 'annulation' | 'avis_annulation';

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
 * Vouvoiement, comme les autres textes du site écrits par le code ; les e-mails, eux, tutoient.
 */
export const TEXTES_ECHEC_EMAIL = {
  reservation:
    'Problème technique : l’e-mail de confirmation n’a pas pu être envoyé, mais votre réservation est bien enregistrée dans vos séances.',
  modification:
    'Problème technique : l’e-mail de confirmation n’a pas pu être envoyé, mais votre modification est bien enregistrée dans vos séances.',
  annulation: (nombre: number): string =>
    `Problème technique : l’e-mail de confirmation n’a pas pu être envoyé, mais ${
      nombre === 1 ? 'votre annulation est bien enregistrée' : 'vos annulations sont bien enregistrées'
    }.`,
  avisAnnulation: (nom: string, nombre: number): string =>
    `Problème technique : l’e-mail d’avis à ${nom} n’a pas pu être envoyé, mais ${
      nombre === 1 ? 'l’annulation est bien enregistrée' : 'les annulations sont bien enregistrées'
    }.`,
} as const;

/**
 * Envoie l'e-mail au membre. Rend vrai s'il est parti.
 * Ne lève jamais d'erreur : l'écriture est déjà validée, une panne ici ne doit pas faire croire qu'elle a échoué.
 * Le journal garde la sorte d'e-mail, le destinataire (par son identifiant), le nombre d'essais et le code d'erreur ;
 * jamais l'adresse ni le texte.
 */
export async function envoyerAuMembre(dependances: Dependances, identite: Identite, avis: Avis): Promise<boolean> {
  let echec: Record<string, unknown>;
  try {
    const email = await requetes.emailDuMembre(dependances.db, avis.membreId);
    if (email === undefined) {
      echec = { code: 'membre_introuvable' };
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
