/**
 * Ajout des créneaux de démonstration avec le compte creno_tools (SPEC.md, « Créneaux de démonstration »).
 * Seuls les créneaux absents sont ajoutés ; rien n'est supprimé ni annulé. Ensuite, les deux figurants
 * réservent l'atelier par la même fonction que le clic sur « Confirmer » : les règles métier s'appliquent.
 */
import { COMPTES_DEMO, type Poste } from '@creno/server-kit';
import { reserverResultatSchema } from '@creno/shared';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { dansUneTransaction } from '../db/pool.js';
import * as requetes from '../db/requetes.js';
import type { Dependances } from '../tools/commun.js';
import { reserver } from '../tools/reserver.js';
import type { SourceMeteo } from '../weather/memoire.js';
import { planDeDemonstration } from './plan-demo.js';

/** Ce que le script a fait. */
export interface RapportCreneaux {
  readonly ajoutes: number;
  readonly dejaPresents: number;
  /** Une ligne par figurant : « Marc Petit : réservé », ou la raison d'un refus. */
  readonly figurants: string[];
}

/**
 * Source de météo du script : il ne l'interroge jamais. La réservation après le clic n'appelle pas
 * Open-Meteo ; si cela changeait, la météo serait « inconnue », sans appel réseau.
 */
export const SANS_METEO: SourceMeteo = {
  previsions: async () => ({ ok: false, raison: 'la démonstration n’interroge pas la météo' }),
};

/**
 * Envoi d'e-mails du script : il n'envoie rien. Les figurants ne sont pas de vraies personnes, et leur réservation
 * de l'atelier est une donnée de démonstration, pas une action à confirmer par e-mail. Rien n'est à envoyer :
 * l'envoi est donc compté comme réussi, sans aucun essai.
 */
export const SANS_COURRIER: Poste = {
  envoyer: async () => ({ envoye: true, essais: 0 }),
};

/**
 * Ajoute les créneaux du plan qui manquent, puis fait réserver l'atelier par les deux figurants.
 *
 * @param semaines réglage SEMAINES_DE_DEMONSTRATION.
 * @throws Error si un lieu du plan manque (migrations non appliquées) ou si un figurant manque
 *   (script des comptes pas encore lancé). Les créneaux ajoutés restent : une relance les reconnaîtra.
 */
export async function ajouterCreneauxDemo(dependances: Dependances, maintenant: Date, semaines: number): Promise<RapportCreneaux> {
  const plan = planDeDemonstration(maintenant, semaines);

  const ajout = await dansUneTransaction(dependances.db, async (client) => {
    let ajoutes = 0;
    let dejaPresents = 0;
    let atelierId: number | undefined;
    for (const prevu of plan) {
      const lieuId = await requetes.idLieu(client, prevu.site, prevu.espace);
      if (lieuId === undefined) {
        throw new Error(`Lieu inconnu : ${prevu.site}, ${prevu.espace}. Les migrations ont-elles été appliquées ?`);
      }
      let id = await requetes.idCreneauIdentique(client, { debut: prevu.debut, lieuId, titre: prevu.titre });
      if (id === undefined) {
        id = await requetes.ajouterCreneau(client, { ...prevu, lieuId });
        ajoutes += 1;
      } else {
        dejaPresents += 1;
      }
      if (prevu.aRemplir) {
        atelierId = id;
      }
    }
    return { ajoutes, dejaPresents, atelierId };
  });

  const figurants = ajout.atelierId === undefined ? [] : await remplirAtelier(dependances, ajout.atelierId);
  return { ajoutes: ajout.ajoutes, dejaPresents: ajout.dejaPresents, figurants };
}

/** Les deux figurants réservent l'atelier, chacun par l'outil `reserver`, avec l'origine `confirmation`. */
async function remplirAtelier(dependances: Dependances, atelierId: number): Promise<string[]> {
  const lignes: string[] = [];
  for (const compte of COMPTES_DEMO.filter((c) => c.figurant)) {
    const membreId = await requetes.idMembreParEmail(dependances.db, compte.email);
    if (membreId === undefined) {
      throw new Error(
        `Figurant introuvable : ${compte.email}. Lancez d'abord le script des comptes (npm run demo:comptes -w @creno/back).`,
      );
    }
    // Identité construite par ce script, code de confiance lancé à la main : jamais par le modèle.
    const reponse = await reserver({ creneauId: atelierId }, { membreId, profil: 'membre', origine: 'confirmation' }, dependances);
    lignes.push(`${compte.nom} : ${decrireReponse(reponse)}`);
  }
  return lignes;
}

/** Résume la réponse de l'outil en une courte phrase, écrite par le code. */
function decrireReponse(reponse: CallToolResult): string {
  if (reponse.isError === true) {
    const texte = reponse.content.map((bloc) => (bloc.type === 'text' ? bloc.text : '')).join(' ');
    return `erreur (${texte})`;
  }
  const resultat = reserverResultatSchema.parse(reponse.structuredContent);
  return resultat.statut === 'reservee' ? 'réservé' : `non réservé (${resultat.resume})`;
}
