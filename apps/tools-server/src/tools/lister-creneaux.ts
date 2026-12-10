/**
 * Outil `lister_creneaux` : les créneaux à venir, avec places restantes et verdict météo calculés par le code.
 * Profils : membre et responsable. Le membre ne voit que les créneaux ouverts ; le responsable voit aussi
 * les créneaux annulés, avec leur statut. SPEC.md, « Outils et périmètre de chaque outil » et « Le responsable ».
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { maintenant, versIsoBruxelles, type Identite } from '@creno/server-kit';
import {
  listerCreneauxParametresSchema,
  listerCreneauxResultatSchema,
  type CreneauAffiche,
  type ListerCreneauxParametres,
  type ListerCreneauxResultat,
} from '@creno/shared';
import { PERIODE_LISTER_CRENEAUX } from '../config/settings.js';
import * as requetes from '../db/requetes.js';
import { estExterieur } from '../rules/meteo.js';
import { periodeDeRecherche } from '../rules/periode.js';
import { placesRestantes } from '../rules/places.js';
import { meteoDesSeances } from '../weather/meteo-seances.js';
import { journaliser, proteger, refus, resultat, verifierProfil, type Dependances } from './commun.js';

export const NOM_OUTIL = 'lister_creneaux';

const DESCRIPTION =
  'Liste les créneaux à venir du club, avec les places restantes et la météo prévue pour les séances ' +
  'en extérieur. Sans période : les 7 prochains jours. Au plus 31 jours par demande. Les heures sont ' +
  'celles de Bruxelles. Les valeurs (places, météo) sont calculées par le serveur : ne les modifie pas.';

/**
 * Liste les créneaux pour la personne du jeton.
 *
 * Refus (sans rien lire) : période inversée ou trop longue. Séances déjà commencées : jamais listées,
 * elles ne se réservent plus. Météo : null pour la salle ; « inconnue » si Open-Meteo ne répond pas.
 *
 * @param parametres période donnée par le modèle, déjà vérifiée par le schéma.
 * @param identite personne connectée, issue du jeton signé.
 */
export async function listerCreneaux(
  parametres: ListerCreneauxParametres,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const interdit = await verifierProfil(NOM_OUTIL, identite, ['membre', 'responsable'], dependances);
  if (interdit !== null) {
    return interdit;
  }

  const instant = maintenant();
  const periode = periodeDeRecherche(parametres, instant, PERIODE_LISTER_CRENEAUX);
  if (!periode.ok) {
    return refus(periode.explication);
  }

  const lignes = await requetes.listerCreneaux(dependances.db, {
    apres: instant,
    debut: periode.debut,
    fin: periode.fin,
    avecAnnules: identite.profil === 'responsable',
  });
  const meteo = await meteoDesSeances(lignes, dependances.meteo, instant, (raison, coordonnees) =>
    journaliser(dependances, identite, 'erreur', { source: 'open-meteo', raison, coordonnees }),
  );

  const creneaux: CreneauAffiche[] = lignes.map((ligne) => ({
    id: ligne.id,
    titre: ligne.titre,
    type: ligne.type,
    debut: versIsoBruxelles(ligne.debut),
    fin: versIsoBruxelles(ligne.fin),
    site: ligne.site,
    espace: ligne.espace,
    exterieur: estExterieur(ligne.espace),
    niveauRequis: ligne.niveauRequis,
    placesRestantes: placesRestantes(ligne.nombrePlaces, ligne.reservationsActives),
    statut: ligne.statut,
    meteo: meteo.get(ligne.id) ?? null,
  }));
  const donnees: ListerCreneauxResultat = {
    debut: versIsoBruxelles(periode.debut),
    fin: versIsoBruxelles(periode.fin),
    creneaux,
  };
  return resultat(donnees);
}

/** Inscrit l'outil sur le serveur MCP de la requête, pour la personne du jeton. */
export function enregistrerListerCreneaux(serveur: McpServer, identite: Identite, dependances: Dependances): void {
  serveur.registerTool(
    NOM_OUTIL,
    {
      title: 'Lister les créneaux',
      description: DESCRIPTION,
      inputSchema: listerCreneauxParametresSchema,
      outputSchema: listerCreneauxResultatSchema,
      annotations: { readOnlyHint: true },
    },
    (parametres) => proteger(NOM_OUTIL, identite, dependances, () => listerCreneaux(parametres, identite, dependances)),
  );
}
