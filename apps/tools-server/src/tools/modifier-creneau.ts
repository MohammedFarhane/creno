/**
 * Outil `modifier_creneau`, réservé au responsable : change un créneau ouvert, en gardant ses réservations.
 * Origine `confirmation` (bouton « Confirmer ») : revérifie tout, écrit, puis prévient chaque inscrit par e-mail.
 * Toute autre origine : vérification à blanc. SPEC.md, « Le responsable et ses créneaux » (décisions du 14 décembre 2026).
 */
import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';
import { decrireHoraire, heureBruxelles, jourBruxelles, maintenant, type Identite } from '@creno/server-kit';
import {
  LIBELLES_ESPACE,
  LIBELLES_NIVEAU,
  LIBELLES_TYPE_CRENEAU,
  modifierCreneauParametresSchema,
  modifierCreneauResultatSchema,
  OUTIL_MODIFIER_CRENEAU,
  type ModifierCreneauParametres,
  type ModifierCreneauResultat,
} from '@creno/shared';
import { dansUneTransaction, type Executeur } from '../db/pool.js';
import * as requetes from '../db/requetes.js';
import type { CreneauLu, MembreListeLu } from '../db/requetes.js';
import { repondreApresAvisAuxInscrits, TEXTES_ECHEC_EMAIL, type AvisInscrits } from '../mail/envoyer.js';
import { modeleAvisCreneauModifie } from '../mail/modeles.js';
import { avertissementsInscrits, verifierCreneauModifiable, type InscritAVerifier, type RefusCreneau } from '../rules/creneau.js';
import { decrireSeance, preparerCreneau, proteger, resultat, verifierResponsable, type CreneauPret, type Dependances } from './commun.js';

export const NOM_OUTIL = OUTIL_MODIFIER_CRENEAU.nom;

/** Décision du code, la même à blanc et après le clic. */
type DecisionModificationCreneau =
  | {
      readonly ok: true;
      readonly avant: CreneauLu;
      readonly apres: CreneauPret;
      /** Une ligne par champ qui change : « Places : 10 (au lieu de 8) ». Montrées au responsable et aux inscrits. */
      readonly changements: readonly string[];
      readonly inscrits: readonly MembreListeLu[];
      readonly avertissements: readonly string[];
    }
  | { readonly ok: false; readonly refus: RefusCreneau };

/**
 * Modifie, ou vérifie à blanc, un créneau.
 *
 * Qui peut l'appeler : le responsable seulement, d'après le jeton puis d'après la base.
 * Ce qu'il refuse : un créneau inconnu, annulé ou commencé ; une demande qui ne change rien ; un créneau final qui
 * ne suit pas les règles d'un ajout (lieu, sortie en falaise, horaires, début à venir), ou qui aurait moins de places
 * que de réservations actives. Un inscrit rendu non conforme garde sa réservation : le responsable est averti.
 */
export async function modifierCreneau(
  parametres: ModifierCreneauParametres,
  identite: Identite,
  dependances: Dependances,
): Promise<CallToolResult> {
  const interdit = await verifierResponsable(NOM_OUTIL, identite, dependances);
  if (interdit !== null) {
    return interdit;
  }
  if (identite.origine !== 'confirmation') {
    const creneau = await requetes.lireCreneau(dependances.db, parametres.creneauId);
    const decision = await deciderModificationCreneau(parametres, creneau, dependances.db, maintenant());
    return resultat(decision.ok ? donnees('a_confirmer', decision) : donneesRefus(parametres.creneauId, decision.refus));
  }
  return modifierPourDeBon(parametres, identite, dependances);
}

/**
 * Applique les règles à la demande : le créneau doit pouvoir être modifié, puis le créneau final est préparé
 * comme un ajout, avec les champs donnés et, pour les autres, les valeurs actuelles.
 */
async function deciderModificationCreneau(
  parametres: ModifierCreneauParametres,
  avant: CreneauLu | undefined,
  db: Executeur,
  instant: Date,
): Promise<DecisionModificationCreneau> {
  if (avant === undefined) {
    return { ok: false, refus: { raison: 'creneau_introuvable', explication: 'Ce créneau n’existe pas.' } };
  }
  const interdit = verifierCreneauModifiable(avant, instant);
  if (interdit !== null) {
    return { ok: false, refus: interdit };
  }
  const preparation = await preparerCreneau(
    {
      titre: parametres.titre ?? avant.titre,
      type: parametres.type ?? avant.type,
      lieuId: parametres.lieuId ?? avant.lieuId,
      jour: parametres.jour ?? jourBruxelles(avant.debut),
      heureDebut: parametres.heureDebut ?? heureBruxelles(avant.debut),
      heureFin: parametres.heureFin ?? heureBruxelles(avant.fin),
      niveauRequis: parametres.niveauRequis ?? avant.niveauRequis,
      nombrePlaces: parametres.nombrePlaces ?? avant.nombrePlaces,
    },
    db,
    instant,
    avant.reservationsActives,
  );
  if (!preparation.ok) {
    return preparation;
  }
  const apres = preparation.pret;
  const changements = decrireChangements(avant, apres);
  if (changements.length === 0) {
    return { ok: false, refus: { raison: 'aucun_changement', explication: 'Cette demande ne change rien au créneau.' } };
  }

  // Avertissements : seulement si le niveau requis ou les horaires changent, les deux seules causes possibles.
  const inscrits = await requetes.inscritsDuCreneau(db, avant.id);
  const niveauChange = apres.valeurs.niveauRequis !== avant.niveauRequis ? apres.valeurs.niveauRequis : null;
  const horaireChange = memeHoraire(avant, apres) ? null : { debut: apres.valeurs.debut, fin: apres.valeurs.fin };
  const aVerifier: InscritAVerifier[] = [];
  for (const inscrit of inscrits) {
    const seances = horaireChange === null ? [] : await requetes.seancesReservees(db, inscrit.id);
    aVerifier.push({ ...inscrit, autresSeances: seances.filter((seance) => seance.creneauId !== avant.id) });
  }
  const avertissements = avertissementsInscrits(aVerifier, niveauChange, horaireChange);
  return { ok: true, avant, apres, changements, inscrits, avertissements };
}

/**
 * Écriture après le clic : dans une transaction, avec le créneau verrouillé, il est relu et les règles revérifiées
 * avant d'écrire. Le même verrou que `reserver` : une réservation et une modification du même créneau passent
 * l'une après l'autre, et le nombre de places est comparé aux réservations du moment. Les e-mails partent une fois
 * la transaction validée, jamais avant.
 */
async function modifierPourDeBon(parametres: ModifierCreneauParametres, identite: Identite, dependances: Dependances): Promise<CallToolResult> {
  const ecriture = await dansUneTransaction(
    dependances.db,
    async (client): Promise<{ donnees: ModifierCreneauResultat; avis: AvisInscrits | null }> => {
      await requetes.verrouillerCreneau(client, parametres.creneauId);
      const creneau = await requetes.lireCreneau(client, parametres.creneauId);
      const decision = await deciderModificationCreneau(parametres, creneau, client, maintenant());
      if (!decision.ok) {
        return { donnees: donneesRefus(parametres.creneauId, decision.refus), avis: null };
      }
      const modifie = await requetes.modifierCreneau(client, decision.avant.id, decision.apres.valeurs);
      if (!modifie) {
        // Impossible sous le verrou du créneau, qui vient d'être relu ouvert ; si cela arrivait, la transaction est défaite.
        throw new Error('Le créneau n’a pas pu être modifié : modification abandonnée.');
      }
      return { donnees: donnees('modifie', decision), avis: avisAuxInscrits(decision) };
    },
  );
  return repondreApresAvisAuxInscrits(ecriture, identite, dependances);
}

/** L'avis à chaque inscrit : la séance telle qu'elle était, et seulement ce qui change (décision du 14 décembre 2026). */
function avisAuxInscrits(decision: Extract<DecisionModificationCreneau, { ok: true }>): AvisInscrits | null {
  if (decision.inscrits.length === 0) {
    return null;
  }
  return {
    sorte: 'avis_creneau_modifie',
    inscrits: decision.inscrits.map((inscrit) => ({
      membreId: inscrit.id,
      nom: inscrit.nom,
      modele: modeleAvisCreneauModifie(inscrit.nom, decision.avant, decision.changements),
    })),
    siEchec: (noms) => TEXTES_ECHEC_EMAIL.avisInscrits(noms, 'modification'),
  };
}

function memeHoraire(avant: CreneauLu, apres: CreneauPret): boolean {
  return avant.debut.getTime() === apres.valeurs.debut.getTime() && avant.fin.getTime() === apres.valeurs.fin.getTime();
}

/** Une ligne par champ qui change, avant et après, écrite par le code. Vide si rien ne change. */
function decrireChangements(avant: CreneauLu, apres: CreneauPret): string[] {
  const nouveau = apres.valeurs;
  const lignes: string[] = [];
  const ligne = (champ: string, valeurApres: string, valeurAvant: string) => {
    if (valeurApres !== valeurAvant) {
      lignes.push(`${champ} : ${valeurApres} (au lieu de ${valeurAvant})`);
    }
  };
  ligne('Titre', `« ${nouveau.titre} »`, `« ${avant.titre} »`);
  ligne('Type', LIBELLES_TYPE_CRENEAU[nouveau.type], LIBELLES_TYPE_CRENEAU[avant.type]);
  ligne(
    'Lieu',
    `${apres.seance.site}, ${LIBELLES_ESPACE[apres.seance.espace].toLowerCase()}`,
    `${avant.site}, ${LIBELLES_ESPACE[avant.espace].toLowerCase()}`,
  );
  ligne('Horaire', decrireHoraire(nouveau.debut, nouveau.fin), decrireHoraire(avant.debut, avant.fin));
  ligne('Niveau requis', LIBELLES_NIVEAU[nouveau.niveauRequis], LIBELLES_NIVEAU[avant.niveauRequis]);
  ligne('Places', String(nouveau.nombrePlaces), String(avant.nombrePlaces));
  return lignes;
}

/** Les données d'une modification à confirmer ou faite, avec le résumé écrit par le code. */
function donnees(statut: 'a_confirmer' | 'modifie', decision: Extract<DecisionModificationCreneau, { ok: true }>): ModifierCreneauResultat {
  const debut = statut === 'a_confirmer' ? 'Modifier' : 'Modifié :';
  const lignes = [`${debut} ${decrireSeance(decision.avant)}, avec ces changements :`, ...decision.changements.map((l) => `- ${l}`)];
  if (decision.inscrits.length > 0) {
    lignes.push(
      statut === 'a_confirmer'
        ? 'Les inscrits gardent leur réservation et seront prévenus par e-mail.'
        : 'Les inscrits gardent leur réservation et sont prévenus par e-mail.',
    );
  }
  return {
    statut,
    creneauId: decision.avant.id,
    resume: lignes.join('\n'),
    avertissements: [...decision.avertissements],
    raisonRefus: null,
  };
}

/** Les données d'un refus : rien n'est écrit. */
function donneesRefus(creneauId: number, refus: RefusCreneau): ModifierCreneauResultat {
  return { statut: 'refuse', creneauId, resume: refus.explication, avertissements: [], raisonRefus: refus.raison };
}

/** Inscrit l'outil sur le serveur MCP de la requête, pour la personne du jeton. */
export function enregistrerModifierCreneau(serveur: McpServer, identite: Identite, dependances: Dependances): void {
  serveur.registerTool(
    NOM_OUTIL,
    {
      title: 'Modifier un créneau',
      description: OUTIL_MODIFIER_CRENEAU.description,
      inputSchema: modifierCreneauParametresSchema,
      outputSchema: modifierCreneauResultatSchema,
    },
    (parametres) => proteger(NOM_OUTIL, identite, dependances, () => modifierCreneau(parametres, identite, dependances)),
  );
}
