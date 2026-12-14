/**
 * Outil `liste_inscrits` : numéro, nom et niveau des inscrits d'un créneau. Lecture seule, réservée au responsable.
 * SPEC.md, « Le responsable et ses créneaux » et « Interdits », n° 2 (décision du 14 décembre 2026).
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { versIsoBruxelles, type Identite } from '@creno/server-kit';
import {
  listeInscritsParametresSchema,
  listeInscritsResultatSchema,
  OUTIL_LISTE_INSCRITS,
  type ListeInscritsParametres,
  type ListeInscritsResultat,
} from '@creno/shared';
import * as requetes from '../db/requetes.js';
import { proteger, refus, resultat, verifierResponsable, type Dependances } from './commun.js';

export const NOM_OUTIL = OUTIL_LISTE_INSCRITS.nom;

/**
 * Liste les inscrits d'un créneau, c'est-à-dire les personnes qui y ont une réservation active,
 * par ordre alphabétique.
 *
 * Qui peut l'appeler : le responsable seulement, d'après le jeton puis d'après la base. Un membre n'obtient
 * jamais la liste des inscrits d'une séance (SPEC.md, « Interdits », n° 2).
 * Ce qui sort : le créneau, pour le nommer, puis numéro, nom et niveau de chaque inscrit, jamais l'e-mail.
 * Un créneau annulé n'a plus d'inscrits : ses réservations ont été annulées avec lui.
 */
export async function listeInscrits(
  parametres: ListeInscritsParametres,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const interdit = await verifierResponsable(NOM_OUTIL, identite, dependances);
  if (interdit !== null) {
    return interdit;
  }
  const creneau = await requetes.lireCreneau(dependances.db, parametres.creneauId);
  if (creneau === undefined) {
    return refus('Ce créneau n’existe pas.');
  }
  const inscrits = await requetes.inscritsDuCreneau(dependances.db, creneau.id);
  const donnees: ListeInscritsResultat = {
    creneau: {
      id: creneau.id,
      titre: creneau.titre,
      debut: versIsoBruxelles(creneau.debut),
      fin: versIsoBruxelles(creneau.fin),
      statut: creneau.statut,
    },
    inscrits: inscrits.map((inscrit) => ({ id: inscrit.id, nom: inscrit.nom, niveau: inscrit.niveau })),
  };
  return resultat(donnees);
}

/** Inscrit l'outil sur le serveur MCP de la requête, pour la personne du jeton. */
export function enregistrerListeInscrits(serveur: McpServer, identite: Identite, dependances: Dependances): void {
  serveur.registerTool(
    NOM_OUTIL,
    {
      title: 'Voir les inscrits',
      description: OUTIL_LISTE_INSCRITS.description,
      inputSchema: listeInscritsParametresSchema,
      outputSchema: listeInscritsResultatSchema,
      annotations: { readOnlyHint: true },
    },
    (parametres) => proteger(NOM_OUTIL, identite, dependances, () => listeInscrits(parametres, identite, dependances)),
  );
}
