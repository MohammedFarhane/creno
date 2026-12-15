/**
 * Envoi d'e-mails par SMTP, avec nodemailer, en plusieurs essais. Aucun texte métier ici : le destinataire,
 * le sujet et le texte viennent de l'appelant, qui les fixe par le code (SPEC.md, « Par e-mail »).
 * Après le dernier essai manqué, l'échec est rendu à l'appelant, qui le journalise et prévient la personne.
 */
import { setTimeout as pause } from 'node:timers/promises';
import nodemailer from 'nodemailer';

/** Un e-mail prêt à partir, en texte simple. */
export interface Courrier {
  /** Adresse du destinataire, lue en base par l'appelant : jamais fournie par le modèle. */
  readonly destinataire: string;
  readonly sujet: string;
  readonly texte: string;
}

/**
 * Issue d'un envoi. En cas d'échec, seul le code de l'erreur est gardé (ECONNECTION, ETIMEDOUT…) :
 * le message d'erreur du serveur peut contenir l'adresse du destinataire, qui n'a rien à faire au journal.
 */
export type EnvoiCourrier =
  | { readonly envoye: true; readonly essais: number }
  | { readonly envoye: false; readonly essais: number; readonly code: string };

/** Ce qui envoie les e-mails. Le serveur d'outils reçoit le vrai ; la démonstration en reçoit un qui n'envoie rien. */
export interface Poste {
  envoyer(courrier: Courrier): Promise<EnvoiCourrier>;
}

/** Réglages de l'envoi : l'adresse du serveur SMTP vient de l'environnement, le reste de `settings.ts`. */
export interface ReglagesPoste {
  readonly hote: string;
  readonly port: number;
  /** Expéditeur affiché, par exemple « VerticalSquad Club <ne-pas-repondre@verticalsquad.example> ». */
  readonly expediteur: string;
  /** Délai maximal d'un essai, en millisecondes. */
  readonly delaiMaxMs: number;
  /** Nombre d'essais au total, premier compris. */
  readonly essaisMax: number;
  /** Pause entre deux essais, en millisecondes : laisse à une panne très courte le temps de passer. */
  readonly pauseMs: number;
}

/**
 * Lance un envoi jusqu'à `essaisMax` fois, avec une pause entre deux essais.
 * Séparée de nodemailer pour que les tests vérifient le nombre d'essais sans serveur SMTP.
 *
 * Limite : un essai coupé par le délai a pu être accepté par le serveur juste avant. Le suivant peut alors
 * produire un doublon. Un e-mail en double vaut mieux qu'un e-mail perdu.
 *
 * @param envoi un essai : il se termine si l'e-mail est parti, il échoue sinon.
 */
export async function essayerPlusieursFois(
  envoi: () => Promise<void>,
  essaisMax: number,
  pauseMs: number,
): Promise<EnvoiCourrier> {
  let code = 'inconnu';
  for (let essai = 1; essai <= essaisMax; essai += 1) {
    try {
      await envoi();
      return { envoye: true, essais: essai };
    } catch (erreur) {
      code = codeErreur(erreur);
    }
    if (essai < essaisMax) {
      await pause(pauseMs);
    }
  }
  return { envoye: false, essais: essaisMax, code };
}

/** Le code d'une erreur de nodemailer ou de Node.js, sans son message (voir `EnvoiCourrier`). */
function codeErreur(erreur: unknown): string {
  if (erreur instanceof Error && 'code' in erreur && typeof erreur.code === 'string') {
    return erreur.code;
  }
  return 'inconnu';
}

/**
 * Crée le poste qui envoie par SMTP. Pas de connexion gardée ouverte : chaque e-mail ouvre la sienne.
 * Chaque essai est borné deux fois : par les délais de connexion de nodemailer et par un signal d'arrêt.
 */
export function creerPoste(reglages: ReglagesPoste): Poste {
  const transport = nodemailer.createTransport({
    host: reglages.hote,
    port: reglages.port,
    secure: false,
    connectionTimeout: reglages.delaiMaxMs,
    greetingTimeout: reglages.delaiMaxMs,
    socketTimeout: reglages.delaiMaxMs,
  });
  return {
    envoyer: (courrier) =>
      essayerPlusieursFois(
        async () => {
          await transport.sendMail({
            from: reglages.expediteur,
            to: courrier.destinataire,
            subject: courrier.sujet,
            text: courrier.texte,
            signal: AbortSignal.timeout(reglages.delaiMaxMs),
          });
        },
        reglages.essaisMax,
        reglages.pauseMs,
      ),
  };
}
