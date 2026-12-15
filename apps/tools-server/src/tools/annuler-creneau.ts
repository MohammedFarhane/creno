/**
 * Outil `annuler_creneau`, réservé au responsable : annule un créneau ouvert et toutes ses réservations actives,
 * par leur statut, sans rien supprimer. Origine `confirmation` (bouton « Confirmer ») : revérifie tout, écrit, puis
 * prévient chaque inscrit par e-mail. Toute autre origine : vérification à blanc.
 * SPEC.md, « Le responsable et ses créneaux » (décisions du 14 décembre 2026).
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { maintenant, type Identite } from '@creno/server-kit';
import {
  annulerCreneauParametresSchema,
  annulerCreneauResultatSchema,
  OUTIL_ANNULER_CRENEAU,
  type AnnulerCreneauParametres,
  type AnnulerCreneauResultat,
} from '@creno/shared';
import { dansUneTransaction } from '../db/pool.js';
import * as requetes from '../db/requetes.js';
import type { CreneauLu, MembreListeLu } from '../db/requetes.js';
import { repondreApresAvisAuxInscrits, TEXTES_ECHEC_EMAIL, type AvisInscrits } from '../mail/envoyer.js';
import { modeleAvisCreneauAnnule } from '../mail/modeles.js';
import { verifierCreneauModifiable, type RefusCreneau } from '../rules/creneau.js';
import { decrireSeance, proteger, resultat, verifierResponsable, type Dependances } from './commun.js';

export const NOM_OUTIL = OUTIL_ANNULER_CRENEAU.nom;

/**
 * Le créneau peut-il être annulé ? Pas s'il est inconnu, déjà annulé ou commencé (décision du 14 décembre 2026).
 * @returns le créneau à annuler, ou le refus.
 */
function deciderAnnulationCreneau(
  creneau: CreneauLu | undefined,
  instant: Date,
): { readonly ok: true; readonly creneau: CreneauLu } | { readonly ok: false; readonly refus: RefusCreneau } {
  if (creneau === undefined) {
    return { ok: false, refus: { raison: 'creneau_introuvable', explication: 'Ce créneau n’existe pas.' } };
  }
  const refus = verifierCreneauModifiable(creneau, instant);
  return refus === null ? { ok: true, creneau } : { ok: false, refus };
}

/**
 * Annule, ou vérifie à blanc, un créneau.
 *
 * Qui peut l'appeler : le responsable seulement, d'après le jeton puis d'après la base.
 * Ce qu'il refuse : un créneau inconnu, déjà annulé (pour la météo ou non) ou déjà commencé.
 * Ce qu'il écrit après le clic : le créneau passe en « annulé », ses réservations actives en « annulée ».
 */
export async function annulerCreneau(
  parametres: AnnulerCreneauParametres,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const interdit = await verifierResponsable(NOM_OUTIL, identite, dependances);
  if (interdit !== null) {
    return interdit;
  }
  if (identite.origine !== 'confirmation') {
    const decision = deciderAnnulationCreneau(await requetes.lireCreneau(dependances.db, parametres.creneauId), maintenant());
    if (!decision.ok) {
      return resultat(donneesRefus(parametres.creneauId, decision.refus));
    }
    return resultat(donnees('a_confirmer', decision.creneau, decision.creneau.reservationsActives));
  }
  return annulerPourDeBon(parametres, identite, dependances);
}

/**
 * Écriture après le clic : dans une transaction, avec le créneau verrouillé, il est relu et la décision revérifiée.
 * Le même verrou que `reserver` : aucune réservation ne peut se glisser entre la lecture des inscrits et
 * l'annulation. Les e-mails partent une fois la transaction validée, aux seuls membres dont la réservation vient
 * d'être annulée.
 */
async function annulerPourDeBon(parametres: AnnulerCreneauParametres, identite: Identite, dependances: Dependances): Promise<CallToolResult> {
  const ecriture = await dansUneTransaction(
    dependances.db,
    async (client): Promise<{ donnees: AnnulerCreneauResultat; avis: AvisInscrits | null }> => {
      await requetes.verrouillerCreneau(client, parametres.creneauId);
      const decision = deciderAnnulationCreneau(await requetes.lireCreneau(client, parametres.creneauId), maintenant());
      if (!decision.ok) {
        return { donnees: donneesRefus(parametres.creneauId, decision.refus), avis: null };
      }
      const creneau = decision.creneau;
      const inscrits = await requetes.inscritsDuCreneau(client, creneau.id);
      const membresAnnules = await requetes.annulerCreneau(client, creneau.id);
      if (membresAnnules === false) {
        // Impossible sous le verrou du créneau, qui vient d'être relu ouvert ; si cela arrivait, la transaction est défaite.
        throw new Error('Le créneau n’a pas pu être annulé : annulation abandonnée.');
      }
      const prevenus = inscrits.filter((inscrit) => membresAnnules.includes(inscrit.id));
      return { donnees: donnees('annule', creneau, membresAnnules.length), avis: avisAuxInscrits(creneau, prevenus) };
    },
  );
  return repondreApresAvisAuxInscrits(ecriture, identite, dependances);
}

/** L'avis à chaque inscrit dont la réservation est annulée avec la séance. */
function avisAuxInscrits(creneau: CreneauLu, inscrits: readonly MembreListeLu[]): AvisInscrits | null {
  if (inscrits.length === 0) {
    return null;
  }
  return {
    sorte: 'avis_creneau_annule',
    inscrits: inscrits.map((inscrit) => ({ membreId: inscrit.id, nom: inscrit.nom, modele: modeleAvisCreneauAnnule(inscrit.nom, creneau) })),
    siEchec: (noms) => TEXTES_ECHEC_EMAIL.avisInscrits(noms, 'annulation'),
  };
}

/**
 * Résumé écrit par le code : « Annuler « Cours » (cours), … » puis, s'il y a des inscrits, ce qu'il advient
 * de leurs réservations.
 * @param reservations les réservations actives, à annuler (à blanc) ou annulées (après le clic).
 */
function donnees(statut: 'a_confirmer' | 'annule', creneau: CreneauLu, reservations: number): AnnulerCreneauResultat {
  const lignes = [statut === 'a_confirmer' ? `Annuler ${decrireSeance(creneau)}.` : `Annulé : ${decrireSeance(creneau)}.`];
  if (reservations > 0) {
    if (statut === 'a_confirmer') {
      lignes.push(
        reservations === 1
          ? 'Sa réservation sera annulée et l’inscrit prévenu par e-mail.'
          : `Ses ${reservations} réservations seront annulées et les inscrits prévenus par e-mail.`,
      );
    } else {
      lignes.push(reservations === 1 ? '1 réservation annulée.' : `${reservations} réservations annulées.`);
    }
  }
  return { statut, creneauId: creneau.id, resume: lignes.join('\n'), avertissements: [], raisonRefus: null };
}

/** Les données d'un refus : rien n'est écrit. */
function donneesRefus(creneauId: number, refus: RefusCreneau): AnnulerCreneauResultat {
  return { statut: 'refuse', creneauId, resume: refus.explication, avertissements: [], raisonRefus: refus.raison };
}

/** Inscrit l'outil sur le serveur MCP de la requête, pour la personne du jeton. */
export function enregistrerAnnulerCreneau(serveur: McpServer, identite: Identite, dependances: Dependances): void {
  serveur.registerTool(
    NOM_OUTIL,
    {
      title: 'Annuler un créneau',
      description: OUTIL_ANNULER_CRENEAU.description,
      inputSchema: annulerCreneauParametresSchema,
      outputSchema: annulerCreneauResultatSchema,
    },
    (parametres) => proteger(NOM_OUTIL, identite, dependances, () => annulerCreneau(parametres, identite, dependances)),
  );
}
