/**
 * Faux modèle des tests : il rejoue des réponses écrites à l'avance, au format de l'API Anthropic, et garde
 * chaque demande reçue. Il joue aussi le modèle malveillant des tests de sécurité. Aucun appel au vrai service.
 */
import type Anthropic from '@anthropic-ai/sdk';
import type { DemandeModele, Modele } from '../src/agent/client.js';

/** Une réponse prévue, éventuellement calculée d'après la demande reçue. */
export type Etape = (demande: DemandeModele) => Anthropic.Message | Promise<Anthropic.Message>;

export interface FauxModele extends Modele {
  /** Copie de chaque demande reçue, dans l'ordre. */
  readonly demandes: DemandeModele[];
}

/** Tokens d'un appel ordinaire : 1 000 en entrée, 100 en sortie, soit 0,00015 $. */
export const USAGE_ORDINAIRE = { input_tokens: 1000, output_tokens: 100 };

/** Crée un faux modèle qui répond par les étapes données, une par appel. Un appel en trop fait échouer le test. */
export function fauxModele(etapes: Etape[]): FauxModele {
  const demandes: DemandeModele[] = [];
  return {
    demandes,
    async envoyer(demande) {
      demandes.push(structuredClone(demande));
      const etape = etapes[demandes.length - 1];
      if (etape === undefined) {
        throw new Error('Le faux modèle n’a plus de réponse prévue.');
      }
      return etape(demande);
    },
  };
}

let compteur = 0;

function message(contenu: unknown[], arret: Anthropic.StopReason, usage: { input_tokens: number; output_tokens: number }): Anthropic.Message {
  return {
    id: `msg_test_${(compteur += 1)}`,
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content: contenu,
    stop_reason: arret,
    stop_sequence: null,
    usage: { ...usage, cache_creation_input_tokens: null, cache_read_input_tokens: null },
  } as unknown as Anthropic.Message;
}

/** Réponse finale en texte. */
export function reponseTexte(texte: string, usage = USAGE_ORDINAIRE, arret: Anthropic.StopReason = 'end_turn'): Etape {
  return () => message([{ type: 'text', text: texte }], arret, usage);
}

/**
 * Demande d'outils, précédée d'un bloc de réflexion comme le fait Haiku 5.5.
 * Chaque appel reçoit un identifiant unique, comme ceux de l'API.
 */
export function demandeOutils(appels: Array<{ nom: string; parametres: unknown }>, usage = USAGE_ORDINAIRE): Etape {
  return () =>
    message(
      [
        { type: 'thinking', thinking: '', signature: `signature-${compteur}` },
        ...appels.map((appel) => ({ type: 'tool_use', id: `toolu_test_${(compteur += 1)}`, name: appel.nom, input: appel.parametres })),
      ],
      'tool_use',
      usage,
    );
}

/** Le modèle injoignable : l'erreur que le SDK lève après ses nouvelles tentatives. */
export function panne(): Etape {
  return () => Promise.reject(new Error('Connection error.'));
}

/** Les textes des résultats d'outils renvoyés au modèle dans une demande, dans l'ordre. */
export function resultatsOutils(demande: DemandeModele | undefined): { texte: string; erreur: boolean }[] {
  const dernier = demande?.messages.at(-1);
  if (dernier === undefined || typeof dernier.content === 'string') {
    return [];
  }
  return dernier.content.flatMap((bloc) =>
    bloc.type === 'tool_result' ? [{ texte: String(bloc.content), erreur: bloc.is_error === true }] : [],
  );
}
