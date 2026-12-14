/**
 * Les outils qui écrivent, vus du back : comment lire leur résultat, ce que le bouton « Confirmer » rejouera,
 * et le texte d'un refus après le clic (SPEC.md, « Validation humaine » ; étape 2).
 * La boucle du chat s'en sert pour mettre une action en attente, le clic pour conclure.
 */
import {
  ajouterCreneauResultatSchema,
  annulerCreneauResultatSchema,
  annulerReservationResultatSchema,
  modifierCreneauResultatSchema,
  modifierReservationResultatSchema,
  OUTIL_AJOUTER_CRENEAU,
  OUTIL_ANNULER_CRENEAU,
  OUTIL_ANNULER_RESERVATION,
  OUTIL_MODIFIER_CRENEAU,
  OUTIL_MODIFIER_RESERVATION,
  OUTIL_RESERVER,
  reserverResultatSchema,
} from '@creno/shared';

/** Le résultat d'un outil qui écrit, ramené à ce qui est commun aux six. */
export interface LectureEcriture {
  /** `a_confirmer` : vérifié à blanc ; `ecrite` : écrit après le clic ; `refusee` : rien n'est écrit. */
  readonly statut: 'a_confirmer' | 'ecrite' | 'refusee';
  /** Le statut tel que l'outil l'a rendu (`reservee`, `modifiee`, `annulees`…) : c'est lui qui est noté au journal. */
  readonly statutOutil: string;
  /** Résumé écrit par le serveur d'outils : ce qui sera fait, ce qui l'a été, ou pourquoi c'est refusé. */
  readonly resume: string;
  readonly avertissements: readonly string[];
  readonly raisonRefus: string | null;
  /** Texte affiché après un clic refusé : le résumé, et ce qui n'a pas été fait. */
  readonly texteRefus: string;
  /**
   * Paramètres que le bouton rejouera. Pour une annulation : la liste précise rendue par le serveur, jamais
   * « toutes ». Le clic annule ainsi exactement ce que le résumé montre (SPEC.md, « Outils », version 1.22).
   */
  readonly parametresDuClic: Record<string, unknown>;
}

/**
 * Lit le résultat d'un outil qui écrit. Rend `undefined` pour un outil qui n'écrit pas, `null` pour un résultat
 * qui ne respecte pas le format partagé (erreur à journaliser par l'appelant).
 *
 * @param parametres les paramètres validés de l'appel, tels que le back les a envoyés.
 */
export function lireEcriture(outil: string, contenu: unknown, parametres: Record<string, unknown>): LectureEcriture | null | undefined {
  switch (outil) {
    case OUTIL_RESERVER.nom: {
      const lecture = reserverResultatSchema.safeParse(contenu);
      if (!lecture.success) {
        return null;
      }
      const { statut, resume, avertissements, raisonRefus } = lecture.data;
      return {
        statut: statut === 'reservee' ? 'ecrite' : statut,
        statutOutil: statut,
        resume,
        avertissements,
        raisonRefus,
        texteRefus: `${resume} Rien n’a été réservé.`,
        parametresDuClic: parametres,
      };
    }
    case OUTIL_MODIFIER_RESERVATION.nom: {
      const lecture = modifierReservationResultatSchema.safeParse(contenu);
      if (!lecture.success) {
        return null;
      }
      const { statut, resume, avertissements, raisonRefus } = lecture.data;
      return {
        statut: statut === 'modifiee' ? 'ecrite' : statut,
        statutOutil: statut,
        resume,
        avertissements,
        raisonRefus,
        texteRefus: `${resume} Rien n’a été modifié : ta réservation actuelle est gardée.`,
        parametresDuClic: parametres,
      };
    }
    case OUTIL_ANNULER_RESERVATION.nom: {
      const lecture = annulerReservationResultatSchema.safeParse(contenu);
      if (!lecture.success) {
        return null;
      }
      const { statut, resume, avertissements, raisonRefus, reservationIds, membreVise } = lecture.data;
      return {
        statut: statut === 'annulees' ? 'ecrite' : statut,
        statutOutil: statut,
        resume,
        avertissements,
        raisonRefus,
        // Pour une réservation qui n'est plus active, le serveur écrit déjà « Rien n'est annulé. ».
        texteRefus: raisonRefus === 'reservation_introuvable' ? resume : `${resume} Rien n’a été annulé.`,
        parametresDuClic:
          membreVise === null ? { reservations: reservationIds } : { reservations: reservationIds, membreViseId: membreVise.id },
      };
    }
    // Les trois écritures du responsable sur un créneau : le clic rejoue les paramètres vérifiés à blanc.
    case OUTIL_AJOUTER_CRENEAU.nom:
      return lireEcritureCreneau(ajouterCreneauResultatSchema.safeParse(contenu), 'ajoute', 'Rien n’a été ajouté.', parametres);
    case OUTIL_MODIFIER_CRENEAU.nom:
      return lireEcritureCreneau(modifierCreneauResultatSchema.safeParse(contenu), 'modifie', 'Rien n’a été modifié.', parametres);
    case OUTIL_ANNULER_CRENEAU.nom:
      return lireEcritureCreneau(annulerCreneauResultatSchema.safeParse(contenu), 'annule', 'Rien n’a été annulé.', parametres);
    default:
      return undefined;
  }
}

/** Le résultat commun aux trois écritures d'un créneau, tel que le schéma partagé l'a lu. */
type LectureCreneau =
  | {
      readonly success: true;
      readonly data: { statut: string; resume: string; avertissements: string[]; raisonRefus: string | null };
    }
  | { readonly success: false };

/**
 * Ramène le résultat d'une écriture de créneau à la forme commune.
 * @param statutEcrit le statut rendu après le clic : `ajoute`, `modifie` ou `annule`.
 * @param rienFait la phrase ajoutée au résumé d'un refus après le clic.
 */
function lireEcritureCreneau(
  lecture: LectureCreneau,
  statutEcrit: string,
  rienFait: string,
  parametres: Record<string, unknown>,
): LectureEcriture | null {
  if (!lecture.success) {
    return null;
  }
  const { statut, resume, avertissements, raisonRefus } = lecture.data;
  return {
    statut: statut === statutEcrit ? 'ecrite' : statut === 'refuse' ? 'refusee' : 'a_confirmer',
    statutOutil: statut,
    resume,
    avertissements,
    raisonRefus,
    texteRefus: `${resume} ${rienFait}`,
    parametresDuClic: parametres,
  };
}

/** Les outils qui écrivent : eux seuls passent par le bouton « Confirmer ». */
const OUTILS_QUI_ECRIVENT: readonly string[] = [
  OUTIL_RESERVER.nom,
  OUTIL_MODIFIER_RESERVATION.nom,
  OUTIL_ANNULER_RESERVATION.nom,
  OUTIL_AJOUTER_CRENEAU.nom,
  OUTIL_MODIFIER_CRENEAU.nom,
  OUTIL_ANNULER_CRENEAU.nom,
];

/** Vrai pour un outil qui écrit, donc qui passe par le bouton « Confirmer ». */
export function estUneEcriture(outil: string): boolean {
  return OUTILS_QUI_ECRIVENT.includes(outil);
}
