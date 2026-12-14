/**
 * Outil `ajouter_creneau`, réservé au responsable : ajoute un créneau ouvert. Origine `confirmation` (bouton
 * « Confirmer ») : revérifie tout, puis écrit. Toute autre origine : vérification à blanc. Aucun e-mail : personne
 * n'est encore inscrit. SPEC.md, « Le responsable et ses créneaux » (décisions du 14 décembre 2026).
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { instantBruxelles, maintenant, type Identite } from '@creno/server-kit';
import {
  ajouterCreneauParametresSchema,
  ajouterCreneauResultatSchema,
  LIBELLES_NIVEAU,
  OUTIL_AJOUTER_CRENEAU,
  type AjouterCreneauParametres,
  type AjouterCreneauResultat,
  type Niveau,
} from '@creno/shared';
import { dansUneTransaction, type Executeur } from '../db/pool.js';
import * as requetes from '../db/requetes.js';
import type { ValeursCreneau } from '../db/requetes.js';
import { verifierCreneauPrevu, type RefusCreneau } from '../rules/creneau.js';
import { decrireSeance, proteger, resultat, verifierResponsable, type Dependances, type SeanceADecrire } from './commun.js';

export const NOM_OUTIL = OUTIL_AJOUTER_CRENEAU.nom;

/** Les champs complets d'un créneau, tels que le responsable les donne : jour et heures de Bruxelles. */
export type ChampsCreneau = AjouterCreneauParametres;

/** Un créneau prêt à écrire : ses valeurs en base, et de quoi le décrire. */
export interface CreneauPret {
  readonly valeurs: ValeursCreneau;
  readonly seance: SeanceADecrire;
}

/**
 * Prépare un créneau à partir de ses champs, puis applique les règles d'un créneau prévu (`rules/creneau.ts`).
 * Le décalage horaire est calculé ici, par le code, jamais par le modèle (SPEC.md, « Outils », décision du
 * 14 décembre 2026). Sert aussi à `modifier_creneau` : un créneau modifié suit les mêmes règles qu'un créneau ajouté.
 *
 * @param reservationsActives 0 pour un ajout ; pour une modification, les réservations actives du créneau.
 * @returns le créneau prêt, ou le premier refus.
 */
export async function preparerCreneau(
  champs: ChampsCreneau,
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

/** « niveau Débutant, 8 places » : la fin de la description d'un créneau dans un résumé. */
export function decrireNiveauEtPlaces(niveauRequis: Niveau, nombrePlaces: number): string {
  return `niveau ${LIBELLES_NIVEAU[niveauRequis]}, ${nombrePlaces} ${nombrePlaces === 1 ? 'place' : 'places'}`;
}

/**
 * Ajoute, ou vérifie à blanc, un créneau.
 *
 * Qui peut l'appeler : le responsable seulement, d'après le jeton puis d'après la base.
 * Ce qu'il refuse : un lieu inconnu ; une sortie hors falaise ; une fin avant le début ; une séance qui commencerait
 * avant maintenant. Deux créneaux au même lieu et à la même heure sont permis (décision du 14 décembre 2026).
 */
export async function ajouterCreneau(
  parametres: AjouterCreneauParametres,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const interdit = await verifierResponsable(NOM_OUTIL, identite, dependances);
  if (interdit !== null) {
    return interdit;
  }
  if (identite.origine !== 'confirmation') {
    const preparation = await preparerCreneau(parametres, dependances.db, maintenant(), 0);
    return resultat(preparation.ok ? donnees('a_confirmer', null, preparation.pret) : donneesRefus(preparation.refus));
  }
  // Après le clic : les règles sont revérifiées avec l'heure du clic, puis le créneau est écrit.
  const donneesEcrites = await dansUneTransaction(dependances.db, async (client): Promise<AjouterCreneauResultat> => {
    const preparation = await preparerCreneau(parametres, client, maintenant(), 0);
    if (!preparation.ok) {
      return donneesRefus(preparation.refus);
    }
    const id = await requetes.ajouterCreneau(client, preparation.pret.valeurs);
    return donnees('ajoute', id, preparation.pret);
  });
  return resultat(donneesEcrites);
}

/** Les données d'un créneau à ajouter ou ajouté, avec le résumé écrit par le code. */
function donnees(statut: 'a_confirmer' | 'ajoute', creneauId: number | null, pret: CreneauPret): AjouterCreneauResultat {
  const description = `${decrireSeance(pret.seance)} ; ${decrireNiveauEtPlaces(pret.valeurs.niveauRequis, pret.valeurs.nombrePlaces)}.`;
  return {
    statut,
    creneauId,
    resume: statut === 'a_confirmer' ? `Ajouter ${description}` : `Ajouté : ${description}`,
    avertissements: [],
    raisonRefus: null,
  };
}

/** Les données d'un refus : rien n'est écrit. */
function donneesRefus(refus: RefusCreneau): AjouterCreneauResultat {
  return { statut: 'refuse', creneauId: null, resume: refus.explication, avertissements: [], raisonRefus: refus.raison };
}

/** Inscrit l'outil sur le serveur MCP de la requête, pour la personne du jeton. */
export function enregistrerAjouterCreneau(serveur: McpServer, identite: Identite, dependances: Dependances): void {
  serveur.registerTool(
    NOM_OUTIL,
    {
      title: 'Ajouter un créneau',
      description: OUTIL_AJOUTER_CRENEAU.description,
      inputSchema: ajouterCreneauParametresSchema,
      outputSchema: ajouterCreneauResultatSchema,
    },
    (parametres) => proteger(NOM_OUTIL, identite, dependances, () => ajouterCreneau(parametres, identite, dependances)),
  );
}
