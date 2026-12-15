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
 * Lit le résultat d'un outil qui écrit. Rend `null` pour un résultat qui ne respecte pas le format partagé (erreur
 * à journaliser par l'appelant), ou pour un outil qui n'écrit pas : l'appelant vérifie d'abord `estUneEcriture`.
 *
 * @param parametres les paramètres validés de l'appel, tels que le back les a envoyés.
 */
export function lireEcriture(outil: string, contenu: unknown, parametres: Record<string, unknown>): LectureEcriture | null {
  switch (outil) {
    case OUTIL_RESERVER.nom: {
      const lecture = reserverResultatSchema.safeParse(contenu);
      return lecture.success ? versLecture(lecture.data, 'reservee', 'Rien n’a été réservé.', parametres) : null;
    }
    case OUTIL_MODIFIER_RESERVATION.nom: {
      const lecture = modifierReservationResultatSchema.safeParse(contenu);
      const rienFait = 'Rien n’a été modifié : ta réservation actuelle est gardée.';
      return lecture.success ? versLecture(lecture.data, 'modifiee', rienFait, parametres) : null;
    }
    case OUTIL_ANNULER_RESERVATION.nom: {
      const lecture = annulerReservationResultatSchema.safeParse(contenu);
      if (!lecture.success) {
        return null;
      }
      const { reservationIds, membreVise, raisonRefus, resume } = lecture.data;
      const parametresDuClic =
        membreVise === null ? { reservations: reservationIds } : { reservations: reservationIds, membreViseId: membreVise.id };
      const ecriture = versLecture(lecture.data, 'annulees', 'Rien n’a été annulé.', parametresDuClic);
      // Pour une réservation qui n'est plus active, le serveur écrit déjà « Rien n'est annulé. ».
      return raisonRefus === 'reservation_introuvable' ? { ...ecriture, texteRefus: resume } : ecriture;
    }
    case OUTIL_AJOUTER_CRENEAU.nom: {
      const lecture = ajouterCreneauResultatSchema.safeParse(contenu);
      return lecture.success ? versLecture(lecture.data, 'ajoute', 'Rien n’a été ajouté.', parametres) : null;
    }
    case OUTIL_MODIFIER_CRENEAU.nom: {
      const lecture = modifierCreneauResultatSchema.safeParse(contenu);
      return lecture.success ? versLecture(lecture.data, 'modifie', 'Rien n’a été modifié.', parametres) : null;
    }
    case OUTIL_ANNULER_CRENEAU.nom: {
      const lecture = annulerCreneauResultatSchema.safeParse(contenu);
      return lecture.success ? versLecture(lecture.data, 'annule', 'Rien n’a été annulé.', parametres) : null;
    }
    default:
      return null;
  }
}

/** Ce que les résultats des six outils qui écrivent ont en commun. */
interface ResultatEcriture {
  readonly statut: string;
  readonly resume: string;
  readonly avertissements: readonly string[];
  readonly raisonRefus: string | null;
}

/**
 * Ramène le résultat d'une écriture à la forme commune.
 *
 * @param statutEcrit le statut que l'outil rend une fois l'écriture faite : `reservee`, `modifiee`, `annulees`,
 *   `ajoute`, `modifie` ou `annule`. Les autres sont « à confirmer » (vérification à blanc) ou un refus.
 * @param rienFait la phrase ajoutée au résumé d'un refus après le clic.
 * @param parametresDuClic les paramètres que le bouton rejouera.
 */
function versLecture(
  resultat: ResultatEcriture,
  statutEcrit: string,
  rienFait: string,
  parametresDuClic: Record<string, unknown>,
): LectureEcriture {
  let statut: LectureEcriture['statut'] = 'a_confirmer';
  if (resultat.statut === statutEcrit) {
    statut = 'ecrite';
  } else if (resultat.statut === 'refusee' || resultat.statut === 'refuse') {
    // Les réservations rendent « refusee », les créneaux « refuse ».
    statut = 'refusee';
  }
  return {
    statut,
    statutOutil: resultat.statut,
    resume: resultat.resume,
    avertissements: resultat.avertissements,
    raisonRefus: resultat.raisonRefus,
    texteRefus: `${resultat.resume} ${rienFait}`,
    parametresDuClic,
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
