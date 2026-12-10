/**
 * Isolation du contenu externe (SPEC.md, « Garde-fous retenus », Injection de prompt).
 * Le message de la personne, chaque résultat d'outil et le résultat d'un clic sont placés entre balises avant
 * d'aller au modèle, qui les traite comme des données, jamais comme des consignes. Leur contenu ne peut pas
 * fermer la balise, ni en ouvrir une autre.
 */

/**
 * Rend les signes `&`, `<` et `>` inoffensifs. Un texte qui contient « </message_utilisateur> » ne peut donc
 * pas sortir de son cadre pour se faire passer pour une consigne. Le modèle lit ces formes sans difficulté.
 * Les guillemets restent intacts : le JSON des résultats d'outils reste lisible.
 */
function neutraliser(texte: string): string {
  return texte.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** Pour la valeur d'un attribut entre guillemets : les guillemets aussi sont neutralisés. */
function neutraliserAttribut(texte: string): string {
  return neutraliser(texte).replaceAll('"', '&quot;');
}

/** Encadre le message écrit par la personne. */
export function encadrerMessage(texte: string): string {
  return `<message_utilisateur>\n${neutraliser(texte)}\n</message_utilisateur>`;
}

/**
 * Encadre le résultat d'un clic sur « Confirmer » ou « Annuler », écrit par le code. La personne ne peut pas
 * fabriquer cette balise : dans ses messages, `<` et `>` sont neutralisés.
 */
export function encadrerClic(texte: string): string {
  return `<clic_bouton>\n${neutraliser(texte)}\n</clic_bouton>`;
}

/**
 * Encadre le résultat d'un outil, ou le refus d'un garde-fou à la place de ce résultat.
 * @param outil nom de l'outil demandé par le modèle ; pour un outil inconnu, il n'a pas été vérifié : il est neutralisé aussi.
 */
export function encadrerResultat(outil: string, texte: string): string {
  return `<resultat_outil nom="${neutraliserAttribut(outil)}">\n${neutraliser(texte)}\n</resultat_outil>`;
}
