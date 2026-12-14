/**
 * Outil `liste_membres` : numéro, nom et niveau des membres du club. Lecture seule, réservée au responsable.
 * SPEC.md, « Le responsable et ses créneaux » et « Interdits », n° 1 (décision du 14 décembre 2026).
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import type { Identite } from '@creno/server-kit';
import { listeMembresResultatSchema, OUTIL_LISTE_MEMBRES, sansParametreSchema, type ListeMembresResultat } from '@creno/shared';
import * as requetes from '../db/requetes.js';
import { proteger, resultat, verifierResponsable, type Dependances } from './commun.js';

export const NOM_OUTIL = OUTIL_LISTE_MEMBRES.nom;

/**
 * Liste les comptes de profil membre, figurants compris, par ordre alphabétique.
 *
 * Qui peut l'appeler : le responsable seulement, d'après le jeton puis d'après la base. Un membre ne voit
 * jamais les données d'un autre (SPEC.md, « Interdits », n° 1).
 * Ce qui sort : numéro, nom et niveau, jamais l'e-mail. Le numéro sert au responsable pour désigner
 * un membre dans `mes_reservations` et `annuler_reservation` (`membreViseId`).
 */
export async function listeMembres(identite: Identite, dependances: Dependances): Promise<CallToolResult> {
  const interdit = await verifierResponsable(NOM_OUTIL, identite, dependances);
  if (interdit !== null) {
    return interdit;
  }
  const membres = await requetes.listerMembres(dependances.db);
  const donnees: ListeMembresResultat = {
    membres: membres.map((membre) => ({ id: membre.id, nom: membre.nom, niveau: membre.niveau })),
  };
  return resultat(donnees);
}

/** Inscrit l'outil sur le serveur MCP de la requête, pour la personne du jeton. */
export function enregistrerListeMembres(serveur: McpServer, identite: Identite, dependances: Dependances): void {
  serveur.registerTool(
    NOM_OUTIL,
    {
      title: 'Voir les membres',
      description: OUTIL_LISTE_MEMBRES.description,
      inputSchema: sansParametreSchema,
      outputSchema: listeMembresResultatSchema,
      annotations: { readOnlyHint: true },
    },
    () => proteger(NOM_OUTIL, identite, dependances, () => listeMembres(identite, dependances)),
  );
}
