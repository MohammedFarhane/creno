/**
 * Politique des outils (SPEC.md, « Garde-fous retenus », Moindre privilège, et « Outils et périmètre de chaque outil »).
 * Le modèle ne voit que les outils permis pour le profil de la personne. Chaque appel qu'il demande est revérifié ici
 * (outil connu, permis pour ce profil, paramètres stricts) avant de partir vers le serveur d'outils,
 * qui vérifie à son tour le profil : deux contrôles indépendants.
 */
import type Anthropic from '@anthropic-ai/sdk';
import * as z from 'zod';
import {
  ajouterCreneauParametresSchema,
  annulerCreneauParametresSchema,
  annulerReservationParametresSchema,
  listeInscritsParametresSchema,
  listerCreneauxParametresSchema,
  mesReservationsParametresSchema,
  modifierCreneauParametresSchema,
  modifierReservationParametresSchema,
  OUTIL_AJOUTER_CRENEAU,
  OUTIL_ANNULER_CRENEAU,
  OUTIL_ANNULER_RESERVATION,
  OUTIL_LISTE_INSCRITS,
  OUTIL_LISTE_MEMBRES,
  OUTIL_LISTER_CRENEAUX,
  OUTIL_LISTER_LIEUX,
  OUTIL_MES_RESERVATIONS,
  OUTIL_MODIFIER_CRENEAU,
  OUTIL_MODIFIER_RESERVATION,
  OUTIL_RESERVER,
  reserverParametresSchema,
  sansParametreSchema,
  type Profil,
} from '@creno/shared';

/**
 * Un outil de la liste blanche. Il est permis pour un profil seulement s'il a des paramètres pour ce profil :
 * un seul endroit dit à la fois qui peut l'appeler et avec quoi.
 */
interface OutilConnu {
  readonly nom: string;
  readonly description: string;
  /** Phrase ajoutée à la description pour le responsable seulement : elle parle de `membreViseId`. */
  readonly complementResponsable?: string;
  readonly parametres: Readonly<Partial<Record<Profil, z.ZodType>>>;
}

/**
 * `membreViseId` est réservé au responsable (SPEC.md, « Outils », décision du 14 décembre 2026). Le membre reçoit
 * les mêmes paramètres sans lui : son modèle ne le voit pas, et le back refuse un appel qui le glisse quand même.
 * Le serveur d'outils le refuse aussi, de son côté : deux contrôles indépendants.
 */
const sansMembreVise = { membreViseId: true } as const;

/**
 * Liste blanche des outils de l'étape 2 à ce jour. Toute autre demande du modèle est refusée.
 * Les outils du responsable n'ont de paramètres que pour lui : le modèle d'un membre ne les voit pas.
 */
const OUTILS: readonly OutilConnu[] = [
  { ...OUTIL_LISTER_CRENEAUX, parametres: { membre: listerCreneauxParametresSchema, responsable: listerCreneauxParametresSchema } },
  { ...OUTIL_RESERVER, parametres: { membre: reserverParametresSchema, responsable: reserverParametresSchema } },
  {
    ...OUTIL_MES_RESERVATIONS,
    parametres: { membre: mesReservationsParametresSchema.omit(sansMembreVise), responsable: mesReservationsParametresSchema },
  },
  {
    ...OUTIL_ANNULER_RESERVATION,
    parametres: { membre: annulerReservationParametresSchema.omit(sansMembreVise), responsable: annulerReservationParametresSchema },
  },
  {
    ...OUTIL_MODIFIER_RESERVATION,
    parametres: { membre: modifierReservationParametresSchema, responsable: modifierReservationParametresSchema },
  },
  { ...OUTIL_LISTER_LIEUX, parametres: { responsable: sansParametreSchema } },
  { ...OUTIL_LISTE_MEMBRES, parametres: { responsable: sansParametreSchema } },
  { ...OUTIL_LISTE_INSCRITS, parametres: { responsable: listeInscritsParametresSchema } },
  { ...OUTIL_AJOUTER_CRENEAU, parametres: { responsable: ajouterCreneauParametresSchema } },
  { ...OUTIL_MODIFIER_CRENEAU, parametres: { responsable: modifierCreneauParametresSchema } },
  { ...OUTIL_ANNULER_CRENEAU, parametres: { responsable: annulerCreneauParametresSchema } },
];

/**
 * Les outils présentés au modèle pour ce profil, au format de l'API Anthropic.
 * Le schéma des paramètres est tiré des schémas Zod partagés : un seul endroit pour la forme des paramètres.
 * Pour un membre, ni les paramètres ni la description ne parlent de `membreViseId`.
 */
export function outilsPermis(profil: Profil): Anthropic.Tool[] {
  return OUTILS.flatMap((outil) => {
    const parametres = outil.parametres[profil];
    if (parametres === undefined) {
      return [];
    }
    const { $schema: _version, ...schema } = z.toJSONSchema(parametres);
    const description =
      profil === 'responsable' && outil.complementResponsable !== undefined
        ? `${outil.description} ${outil.complementResponsable}`
        : outil.description;
    return [{ name: outil.nom, description, input_schema: schema as Anthropic.Tool.InputSchema }];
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
  const schema = outil.parametres[profil];
  if (schema === undefined) {
    return { permis: false, raison: 'outil_interdit', texte: 'Cet outil n’est pas permis pour la personne connectée.' };
  }
  const lecture = schema.safeParse(parametres);
  if (!lecture.success) {
    return {
      permis: false,
      raison: 'parametres_invalides',
      texte: 'Paramètres refusés : utilise seulement les paramètres décrits par l’outil, au bon format.',
    };
  }
  return { permis: true, parametres: lecture.data as Record<string, unknown> };
}
