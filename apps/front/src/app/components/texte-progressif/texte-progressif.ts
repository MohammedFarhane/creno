/**
 * Fait apparaître la réponse du bot lettre par lettre, comme s'il l'écrivait (SPEC.md, « Sorties », « Dans le chat »).
 * La réponse est déjà arrivée en entier : l'effet est seulement visuel et dure 1,5 s au plus, même pour une
 * longue réponse. Si le système demande moins d'animations, le texte s'affiche d'un coup.
 */
import { Component, DestroyRef, afterNextRender, inject, input, output, signal } from '@angular/core';

/** Durée maximale de l'effet, en millisecondes : au-delà, il ferait attendre la personne. */
const DUREE_MAX_MS = 1500;

/** Intervalle entre deux ajouts de lettres, en millisecondes. */
const INTERVALLE_MS = 30;

/** Lettres ajoutées au minimum à chaque intervalle : environ 66 par seconde pour un texte court. */
const LETTRES_PAR_PAS_MIN = 2;

@Component({
  selector: 'app-texte-progressif',
  // Deux copies du texte : la complète pour les lecteurs d'écran, lue une seule fois ;
  // la partie animée pour les yeux, cachée aux lecteurs d'écran pour qu'ils ne lisent pas chaque lettre.
  template: `<span class="visuellement-cache">{{ texte() }}</span
    ><span class="anime" aria-hidden="true">{{ affiche() }}</span>`,
  styles: `
    .anime {
      white-space: pre-wrap;
    }
  `,
})
export class TexteProgressif {
  /** Le texte complet. */
  readonly texte = input.required<string>();

  /** Prévient quand tout le texte est affiché : la page montre alors les cartes et les boutons. */
  readonly fini = output<void>();

  /** La partie du texte déjà affichée. */
  protected readonly affiche = signal('');

  constructor() {
    let minuterie: ReturnType<typeof setInterval> | undefined;
    // Le texte vidé par « Nouvelle conversation » pendant l'effet : on arrête la minuterie.
    inject(DestroyRef).onDestroy(() => clearInterval(minuterie));

    // L'effet démarre une fois le composant affiché, et seulement dans un navigateur.
    afterNextRender(() => {
      const texte = this.texte();
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this.affiche.set(texte);
        this.fini.emit();
        return;
      }
      const pas = Math.max(LETTRES_PAR_PAS_MIN, Math.ceil(texte.length / (DUREE_MAX_MS / INTERVALLE_MS)));
      let longueur = 0;
      minuterie = setInterval(() => {
        longueur = Math.min(texte.length, longueur + pas);
        this.affiche.set(texte.slice(0, longueur));
        if (longueur === texte.length) {
          clearInterval(minuterie);
          this.fini.emit();
        }
      }, INTERVALLE_MS);
    });
  }
}
