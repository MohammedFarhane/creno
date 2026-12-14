/**
 * Outil `lister_lieux` : les lieux du club, pour placer un créneau. Lecture seule, réservée au responsable.
 * SPEC.md, « Outils et périmètre de chaque outil » et « Lieux de démonstration ».
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import type { Identite } from '@creno/server-kit';
import { listerLieuxResultatSchema, OUTIL_LISTER_LIEUX, sansParametreSchema, type ListerLieuxResultat } from '@creno/shared';
import * as requetes from '../db/requetes.js';
import { estExterieur } from '../rules/meteo.js';
import { proteger, resultat, verifierResponsable, type Dependances } from './commun.js';

export const NOM_OUTIL = OUTIL_LISTER_LIEUX.nom;

/**
 * Liste les lieux, par site puis par espace, avec leur numéro.
 *
 * Qui peut l'appeler : le responsable seulement, d'après le jeton puis d'après la base.
 * Pourquoi un outil : le responsable choisit le lieu d'un créneau dans cette liste, il n'en ajoute pas.
 * `exterieur` est déduit de l'espace par la règle partagée avec la météo.
 */
export async function listerLieux(identite: Identite, dependances: Dependances): Promise<CallToolResult> {
  const interdit = await verifierResponsable(NOM_OUTIL, identite, dependances);
  if (interdit !== null) {
    return interdit;
  }
  const lieux = await requetes.listerLieux(dependances.db);
  const donnees: ListerLieuxResultat = {
    lieux: lieux.map((lieu) => ({ id: lieu.id, site: lieu.site, espace: lieu.espace, exterieur: estExterieur(lieu.espace) })),
  };
  return resultat(donnees);
}

/** Inscrit l'outil sur le serveur MCP de la requête, pour la personne du jeton. */
export function enregistrerListerLieux(serveur: McpServer, identite: Identite, dependances: Dependances): void {
  serveur.registerTool(
    NOM_OUTIL,
    {
      title: 'Voir les lieux',
      description: OUTIL_LISTER_LIEUX.description,
      inputSchema: sansParametreSchema,
      outputSchema: listerLieuxResultatSchema,
      annotations: { readOnlyHint: true },
    },
    () => proteger(NOM_OUTIL, identite, dependances, () => listerLieux(identite, dependances)),
  );
}
