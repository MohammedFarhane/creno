/**
 * Appel à Claude avec le SDK Anthropic (SPEC.md, « Choix technique », Modèle, et « Gestion des erreurs »).
 * 30 secondes au plus par appel, 3 appels au total : les nouvelles tentatives ne partent qu'après un échec passager.
 * Le reste du back ne connaît que l'interface `Modele` : les tests la remplacent par un faux modèle.
 */
import Anthropic from '@anthropic-ai/sdk';
import {
  APPELS_CLAUDE_MAX,
  ATTENTE_MAX_CLAUDE_SECONDES,
  DELAI_APPEL_CLAUDE_SECONDES,
  EFFORT_MODELE,
  MAX_TOKENS_REPONSE,
  MODELE,
} from '../config/settings.js';

/** Ce que l'agent envoie au modèle à chaque tour de la boucle. */
export interface DemandeModele {
  readonly system: string;
  readonly tools: Anthropic.Tool[];
  readonly messages: Anthropic.MessageParam[];
}

/** Le modèle, vu par l'agent : une demande, une réponse. */
export interface Modele {
  /**
   * @throws Anthropic.APIError (ou une de ses sous-classes) si Claude reste injoignable après les nouvelles tentatives.
   */
  envoyer(demande: DemandeModele): Promise<Anthropic.Message>;
}

/** Réglages remplaçables, pour les tests seulement : ils n'appellent jamais le vrai service. */
export interface OptionsModele {
  readonly fetch?: typeof fetch;
  readonly delaiAppelMs?: number;
  readonly attenteMaxMs?: number;
}

/**
 * Crée le modèle Claude.
 *
 * Délais et nouvelles tentatives sont confiés au SDK : `timeout` borne chaque appel, `maxRetries` le nombre de
 * nouvelles tentatives. Le SDK ne réessaie qu'après un échec passager : réseau, délai dépassé, et codes 408, 409,
 * 429 et 5xx (service en panne ou surchargé). Une demande refusée (400, clé invalide 401…) échoue aussitôt.
 * L'attente totale est bornée en plus : le SDK obéit sans limite à l'en-tête `retry-after` d'un service surchargé.
 *
 * Aucun paramètre d'échantillonnage (`temperature`…) : Haiku 5.5 les refuse. La réflexion du modèle reste celle
 * par défaut (adaptative), réglée par l'effort.
 *
 * @param cleApi clé d'API, lue dans `.env`. Elle n'est jamais écrite ailleurs.
 */
export function creerModeleClaude(cleApi: string, options: OptionsModele = {}): Modele {
  const client = new Anthropic({
    apiKey: cleApi,
    timeout: options.delaiAppelMs ?? DELAI_APPEL_CLAUDE_SECONDES * 1000,
    maxRetries: APPELS_CLAUDE_MAX - 1,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  });
  const attenteMaxMs = options.attenteMaxMs ?? ATTENTE_MAX_CLAUDE_SECONDES * 1000;

  return {
    envoyer(demande) {
      return client.messages.create(
        {
          model: MODELE,
          max_tokens: MAX_TOKENS_REPONSE,
          output_config: { effort: EFFORT_MODELE },
          system: demande.system,
          tools: demande.tools,
          messages: demande.messages,
        },
        { signal: AbortSignal.timeout(attenteMaxMs) },
      );
    },
  };
}
