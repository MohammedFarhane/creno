/**
 * Préparation commune à tous les tests du front.
 * Le navigateur simulé (jsdom) ne connaît ni `matchMedia` ni `scrollIntoView` : on les remplace par des
 * versions vides. Par défaut, le système ne demande pas moins d'animations ; un test peut le changer
 * avec `preferer(moinsDAnimations)`.
 */
let moinsDAnimations = false;

/** Change la préférence « moins d'animations » du système simulé. */
export function preferer(valeur: { moinsDAnimations: boolean }): void {
  moinsDAnimations = valeur.moinsDAnimations;
}

beforeEach(() => {
  moinsDAnimations = false;
  window.matchMedia = (requete: string) =>
    ({
      matches: requete.includes('prefers-reduced-motion: reduce') && moinsDAnimations,
      media: requete,
    }) as MediaQueryList;
  Element.prototype.scrollIntoView = () => undefined;
});
