/**
 * Modèles des e-mails de l'étape 2 : textes fixes, remplis par le code, en tutoiement (décision du 14 décembre 2026).
 * Le modèle ne choisit ni le destinataire, ni un mot du texte (SPEC.md, « Par e-mail », et CLAUDE.md, règle n° 6).
 * Les avis aux inscrits d'un créneau annulé ou modifié viendront avec les outils du responsable.
 */
import { decrireSeance, type SeanceADecrire } from '../tools/commun.js';

/** Sujet et texte d'un e-mail, sans le destinataire : il est lu en base au moment de l'envoi. */
export interface ModeleCourrier {
  readonly sujet: string;
  readonly texte: string;
}

const SIGNATURE = 'À bientôt,\nVerticalSquad Club';

/** Le corps commun : salutation, contenu, signature. Texte simple, sans HTML. */
function rediger(nom: string, contenu: string): string {
  return `Bonjour ${nom},\n\n${contenu}\n\n${SIGNATURE}`;
}

/** Une séance sur une ligne ; plusieurs, une par ligne avec un tiret. */
function listerSeances(seances: readonly SeanceADecrire[]): string {
  return seances.length === 1
    ? `${decrireSeance(seances[0] as SeanceADecrire)}.`
    : seances.map((seance) => `- ${decrireSeance(seance)}`).join('\n');
}

/** Confirmation d'une réservation, envoyée après le clic (SPEC.md, « Par e-mail », étape 2). */
export function modeleReservation(nom: string, seance: SeanceADecrire): ModeleCourrier {
  return {
    sujet: `Réservation confirmée : ${seance.titre}`,
    texte: rediger(nom, `Ta réservation est confirmée :\n${listerSeances([seance])}`),
  };
}

/** Confirmation d'une modification : la nouvelle séance, puis celle qui est annulée. */
export function modeleModification(nom: string, ancienne: SeanceADecrire, nouvelle: SeanceADecrire): ModeleCourrier {
  return {
    sujet: `Réservation modifiée : ${nouvelle.titre}`,
    texte: rediger(
      nom,
      `Ta réservation est modifiée.\nNouvelle séance : ${decrireSeance(nouvelle)}.\nSéance annulée : ${decrireSeance(ancienne)}.`,
    ),
  };
}

/** Confirmation d'une annulation faite par la personne elle-même : une, plusieurs ou toutes ses réservations. */
export function modeleAnnulation(nom: string, seances: readonly SeanceADecrire[]): ModeleCourrier {
  const une = seances.length === 1;
  return {
    sujet: une ? `Réservation annulée : ${(seances[0] as SeanceADecrire).titre}` : `${seances.length} réservations annulées`,
    texte: rediger(
      nom,
      `${une ? 'Ta réservation est annulée' : `Tes ${seances.length} réservations sont annulées`} :\n${listerSeances(seances)}`,
    ),
  };
}

/**
 * Avis au membre dont le responsable a annulé des réservations. Seul le membre le reçoit : le responsable voit
 * déjà le résultat à l'écran (décision du 14 décembre 2026).
 */
export function modeleAvisAnnulation(nom: string, seances: readonly SeanceADecrire[]): ModeleCourrier {
  const une = seances.length === 1;
  return {
    sujet: une
      ? `Réservation annulée par le responsable : ${(seances[0] as SeanceADecrire).titre}`
      : `${seances.length} réservations annulées par le responsable`,
    texte: rediger(
      nom,
      `Le responsable du club a annulé ${une ? 'ta réservation' : `tes ${seances.length} réservations`} :\n${listerSeances(seances)}`,
    ),
  };
}
