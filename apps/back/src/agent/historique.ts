/**
 * Historique d'une conversation, relu dans la table `journal` (SPEC.md, « Tables techniques », Conversation).
 * Il n'y a pas de table des conversations : les messages reçus, les réponses du bot et les appels d'outils
 * de la conversation suffisent à la reconstruire pour le modèle.
 */
import type Anthropic from '@anthropic-ai/sdk';
import * as z from 'zod';
import type pg from 'pg';
import * as requetes from '../db/requetes.js';
import { encadrerClic, encadrerMessage, encadrerResultat } from '../guardrails/isolation.js';

/**
 * Contenu d'un message reçu ou d'une réponse du bot dans le journal. L'origine « confirmation » marque
 * le texte affiché après un clic sur « Confirmer » ou « Annuler ».
 */
const contenuTexteSchema = z.object({ texte: z.string(), origine: z.literal('confirmation').optional() });

/** Contenu d'un appel d'outil dans le journal : de quoi rejouer l'appel et son résultat. */
const contenuAppelOutilSchema = z.object({
  outil: z.string(),
  appelId: z.string(),
  parametres: z.record(z.string(), z.unknown()),
  resultat: z.string(),
  erreur: z.boolean(),
});
export type ContenuAppelOutil = z.infer<typeof contenuAppelOutilSchema>;

/**
 * Reconstruit les derniers échanges d'une conversation, au format de l'API Anthropic.
 *
 * Seuls les messages reçus et les réponses du bot comptent dans la limite ; les appels d'outils de ces tours
 * sont gardés, pour que le bot sache ce qu'il a déjà trouvé. L'historique commence toujours par un message reçu.
 * Le message reçu et le résultat d'outil sont réencadrés par des balises, comme au premier passage.
 * La réflexion du modèle (blocs « thinking ») n'est pas rejouée d'un message à l'autre : seule la boucle
 * en cours la renvoie, intacte.
 *
 * Le résultat d'un clic sur « Confirmer » ou « Annuler » revient au modèle du côté de la personne, entre balises
 * `<clic_bouton>` : c'est un fait rapporté par le site. Placé du côté du bot, le modèle croirait l'avoir écrit
 * lui-même avant le clic, et se corrigerait (constaté lors de l'essai avec le vrai modèle, le 10 décembre 2026).
 * Deux tours du même côté qui se suivent sont réunis : l'API attend des tours qui alternent.
 * L'appel d'outil fait au moment du clic n'est pas rejoué : ce n'est pas le modèle qui l'a demandé, il n'a donc
 * pas d'identifiant d'appel (`appelId`) et le schéma `contenuAppelOutilSchema` l'écarte.
 *
 * Une ligne au contenu inattendu est ignorée, plutôt que d'envoyer au modèle une donnée mal formée.
 *
 * @param maxMessages nombre de messages reçus et de réponses gardés (20 selon la SPEC).
 */
export async function relireHistorique(db: pg.Pool, conversationId: string, maxMessages: number): Promise<Anthropic.MessageParam[]> {
  const lignes = await requetes.lireConversation(db, conversationId);

  // On garde les `maxMessages` derniers messages (reçus et réponses ; les appels d'outils ne comptent pas), puis on
  // avance jusqu'au premier message reçu : l'historique commence toujours par la personne. Exemple avec maxMessages = 2
  // et les lignes [reçu, réponse, reçu, outil, réponse] : les messages sont aux positions 0, 1, 2 et 4 ; les deux
  // derniers commencent à la position 2, un message reçu : l'historique part de là.
  const positionsDesMessages = lignes.flatMap((ligne, position) => (ligne.type === 'appel_outil' ? [] : [position]));
  let debut = positionsDesMessages[Math.max(0, positionsDesMessages.length - maxMessages)] ?? lignes.length;
  while (debut < lignes.length && lignes[debut]?.type !== 'message_recu') {
    debut += 1;
  }

  const messages: Anthropic.MessageParam[] = [];
  for (const ligne of lignes.slice(debut)) {
    if (ligne.type === 'appel_outil') {
      const appel = contenuAppelOutilSchema.safeParse(ligne.contenu);
      if (appel.success) {
        const { outil, appelId, parametres, resultat, erreur } = appel.data;
        messages.push({ role: 'assistant', content: [{ type: 'tool_use', id: appelId, name: outil, input: parametres }] });
        messages.push({
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: appelId, content: encadrerResultat(outil, resultat), is_error: erreur }],
        });
      }
      continue;
    }
    const texte = contenuTexteSchema.safeParse(ligne.contenu);
    if (!texte.success) {
      continue;
    }
    if (ligne.type === 'message_recu') {
      ajouter(messages, 'user', encadrerMessage(texte.data.texte));
    } else if (texte.data.origine === 'confirmation') {
      ajouter(messages, 'user', encadrerClic(texte.data.texte));
    } else {
      ajouter(messages, 'assistant', texte.data.texte);
    }
  }
  return messages;
}

/**
 * Ajoute un texte du côté donné. S'il suit un tour du même côté, il y est réuni : après un clic, par exemple,
 * le résultat du clic et le message suivant forment un seul tour de la personne.
 */
function ajouter(messages: Anthropic.MessageParam[], role: Anthropic.MessageParam['role'], texte: string): void {
  const precedent = messages.at(-1);
  if (precedent?.role !== role) {
    messages.push({ role, content: texte });
  } else if (typeof precedent.content === 'string') {
    precedent.content = `${precedent.content}\n\n${texte}`;
  } else {
    precedent.content.push({ type: 'text', text: texte });
  }
}
