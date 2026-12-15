/**
 * Outil `ajouter_creneau`, réservé au responsable : ajoute un créneau ouvert. Origine `confirmation` (bouton
 * « Confirmer ») : revérifie tout, puis écrit. Toute autre origine : vérification à blanc. Aucun e-mail : personne
 * n'est encore inscrit. SPEC.md, « Le responsable et ses créneaux » (décisions du 14 décembre 2026).
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { maintenant, type Identite } from '@creno/server-kit';
import {
  ajouterCreneauParametresSchema,
  ajouterCreneauResultatSchema,
  LIBELLES_NIVEAU,
  OUTIL_AJOUTER_CRENEAU,
  type AjouterCreneauParametres,
  type AjouterCreneauResultat,
  type Niveau,
} from '@creno/shared';
import { dansUneTransaction } from '../db/pool.js';
import * as requetes from '../db/requetes.js';
import type { RefusCreneau } from '../rules/creneau.js';
import {
  decrireSeance,
  preparerCreneau,
  proteger,
  resultat,
  verifierResponsable,
  type CreneauPret,
  type Dependances,
} from './commun.js';

export const NOM_OUTIL = OUTIL_AJOUTER_CRENEAU.nom;

/** « niveau Débutant, 8 places » : la fin de la description d'un créneau dans un résumé. */
function decrireNiveauEtPlaces(niveauRequis: Niveau, nombrePlaces: number): string {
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
