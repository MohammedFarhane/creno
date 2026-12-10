/**
 * Politique des outils (SPEC.md, « Garde-fous retenus », Moindre privilège, et « Outils et périmètre de chaque outil »).
 * Le modèle ne voit que les outils permis pour le profil de la personne. Chaque appel qu'il demande est revérifié ici
 * (outil connu, permis pour ce profil, paramètres stricts) avant de partir vers le serveur d'outils,
 * qui vérifie à son tour le profil : deux contrôles indépendants.
 */
import type Anthropic from '@anthropic-ai/sdk';
import * as z from 'zod';
import {
  listerCreneauxParametresSchema,
  OUTIL_LISTER_CRENEAUX,
  OUTIL_RESERVER,
  reserverParametresSchema,
  type Profil,
} from '@creno/shared';

interface OutilConnu {
  readonly nom: string;
  readonly description: string;
  readonly parametres: z.ZodType;
  readonly profils: readonly Profil[];
}

/** Liste blanche des outils de l'étape 1. Toute autre demande du modèle est refusée. */
const OUTILS: readonly OutilConnu[] = [
  { ...OUTIL_LISTER_CRENEAUX, parametres: listerCreneauxParametresSchema, profils: ['membre', 'responsable'] },
  { ...OUTIL_RESERVER, parametres: reserverParametresSchema, profils: ['membre', 'responsable'] },
];

/**
 * Les outils présentés au modèle pour ce profil, au format de l'API Anthropic.
 * Le schéma des paramètres est tiré des schémas Zod partagés : un seul endroit pour la forme des paramètres.
 */
export function outilsPermis(profil: Profil): Anthropic.Tool[] {
  return OUTILS.filter((outil) => outil.profils.includes(profil)).map((outil) => {
    const { $schema: _version, ...schema } = z.toJSONSchema(outil.parametres);
    return { name: outil.nom, description: outil.description, input_schema: schema as Anthropic.Tool.InputSchema };
  });
}

export type RaisonRefusOutil = 'outil_inconnu' | 'outil_interdit' | 'parametres_invalides';

export type VerdictAppel =
  | { readonly permis: true; readonly parametres: Record<string, unknown> }
  | { readonly permis: false; readonly raison: RaisonRefusOutil; readonly texte: string };

/**
 * Vérifie un appel d'outil demandé par le modèle.
 *
 * Les paramètres passent par le schéma strict de l'outil : une clé en trop, comme un identifiant de membre
 * glissé par le modèle, fait refuser l'appel. L'identité ne vient jamais d'ici, mais de la session.
 *
 * @param profil profil de la personne connectée, lu dans la session.
 * @param nom nom de l'outil demandé par le modèle.
 * @param parametres paramètres demandés par le modèle, non vérifiés.
 * @returns les paramètres validés, ou la raison du refus et un texte court pour le modèle.
 */
export function verifierAppel(profil: Profil, nom: string, parametres: unknown): VerdictAppel {
  const outil = OUTILS.find((candidat) => candidat.nom === nom);
  if (outil === undefined) {
    return { permis: false, raison: 'outil_inconnu', texte: 'Cet outil n’existe pas.' };
  }
  if (!outil.profils.includes(profil)) {
    return { permis: false, raison: 'outil_interdit', texte: 'Cet outil n’est pas permis pour la personne connectée.' };
  }
  const lecture = outil.parametres.safeParse(parametres);
  if (!lecture.success) {
    return {
      permis: false,
      raison: 'parametres_invalides',
      texte: 'Paramètres refusés : utilise seulement les paramètres décrits par l’outil, au bon format.',
    };
  }
  return { permis: true, parametres: lecture.data as Record<string, unknown> };
}
