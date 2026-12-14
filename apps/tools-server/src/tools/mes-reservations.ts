/**
 * Outil `mes_reservations` : les réservations actives pas encore terminées de la personne du jeton, ou, pour le responsable,
 * celles d'un membre qu'il désigne. Lecture seule. SPEC.md, « Outils et périmètre de chaque outil »
 * et « Annuler et modifier » (décisions du 10 et du 14 décembre 2026).
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { maintenant, versIsoBruxelles, type Identite } from '@creno/server-kit';
import {
  mesReservationsParametresSchema,
  mesReservationsResultatSchema,
  OUTIL_MES_RESERVATIONS,
  type MesReservationsParametres,
  type MesReservationsResultat,
  type ReservationAffichee,
} from '@creno/shared';
import { DELAI_ANNULATION_HEURES } from '../config/settings.js';
import * as requetes from '../db/requetes.js';
import { raisonNonAnnulable } from '../rules/annulation.js';
import { estTerminee } from '../rules/delais.js';
import { lirePersonnes, proteger, resultat, TEXTES_NON_ANNULABLE, verifierProfil, type Dependances } from './commun.js';

export const NOM_OUTIL = OUTIL_MES_RESERVATIONS.nom;

/** Description lue par le modèle, partagée avec le back (@creno/shared). */
const DESCRIPTION = `${OUTIL_MES_RESERVATIONS.description} ${OUTIL_MES_RESERVATIONS.complementResponsable}`;

/**
 * Liste les réservations pour la personne du jeton.
 *
 * Qui peut l'appeler : un membre, pour lui-même ; le responsable, pour lui-même ou pour un membre (`membreViseId`).
 * Ce qu'il refuse : un membre qui donne `membreViseId`, un membre visé introuvable, une personne du jeton inconnue.
 * Séances terminées : jamais listées. Une séance en cours reste listée jusqu'à sa fin, mais ne s'annule plus
 * (décision du 14 décembre 2026). Pour chaque réservation, le code dit si la personne qui demande peut encore
 * l'annuler : le responsable n'est pas tenu par les 24 h. Sert au chat et à la page « Mes réservations ».
 */
export async function mesReservations(
  parametres: MesReservationsParametres,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const interdit = await verifierProfil(NOM_OUTIL, identite, ['membre', 'responsable'], dependances);
  if (interdit !== null) {
    return interdit;
  }
  const personnes = await lirePersonnes(NOM_OUTIL, identite, parametres.membreViseId, dependances);
  if (!personnes.ok) {
    return personnes.refus;
  }

  const instant = maintenant();
  const parLeResponsable = personnes.acteur.profil === 'responsable';
  const lignes = await requetes.reservationsActivesDuMembre(dependances.db, personnes.cible.id);
  const reservations: ReservationAffichee[] = lignes
    .filter((ligne) => !estTerminee(ligne.fin, instant))
    .map((ligne) => {
      const raison = raisonNonAnnulable(ligne, instant, parLeResponsable, DELAI_ANNULATION_HEURES);
      return {
        id: ligne.id,
        creneauId: ligne.creneauId,
        titre: ligne.titre,
        type: ligne.type,
        debut: versIsoBruxelles(ligne.debut),
        fin: versIsoBruxelles(ligne.fin),
        site: ligne.site,
        espace: ligne.espace,
        origine: ligne.origine,
        annulable: raison === null,
        remarque: raison === null ? null : `Attention : ${TEXTES_NON_ANNULABLE[raison]}.`,
      };
    });

  const donnees: MesReservationsResultat = {
    membreVise: personnes.pourUnMembre ? { id: personnes.cible.id, nom: personnes.cible.nom } : null,
    reservations,
  };
  return resultat(donnees);
}

/** Inscrit l'outil sur le serveur MCP de la requête, pour la personne du jeton. */
export function enregistrerMesReservations(serveur: McpServer, identite: Identite, dependances: Dependances): void {
  serveur.registerTool(
    NOM_OUTIL,
    {
      title: 'Voir les réservations',
      description: DESCRIPTION,
      inputSchema: mesReservationsParametresSchema,
      outputSchema: mesReservationsResultatSchema,
      annotations: { readOnlyHint: true },
    },
    (parametres) => proteger(NOM_OUTIL, identite, dependances, () => mesReservations(parametres, identite, dependances)),
  );
}
