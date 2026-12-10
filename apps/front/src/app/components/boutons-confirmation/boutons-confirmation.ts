/**
 * Proposition d'écriture en attente du clic, avec les boutons « Confirmer » et « Annuler » (SPEC.md, « Validation humaine »).
 * Le résumé et les avertissements sont écrits par le code à partir des paramètres exacts : la personne confirme
 * ce qui sera réellement écrit. Le composant ne décide rien : il signale le clic à la page, qui l'envoie au back.
 */
import { Component, computed, input, output } from '@angular/core';
import type { ActionEnAttente, ConfirmationDemande } from '@creno/shared';
import { formaterHeure } from '../../format';

@Component({
  selector: 'app-boutons-confirmation',
  templateUrl: './boutons-confirmation.html',
  styleUrl: './boutons-confirmation.css',
})
export class BoutonsConfirmation {
  /** La proposition, telle que le back l'a rendue. */
  readonly action = input.required<ActionEnAttente>();

  /** Faux pour une ancienne proposition, remplacée ou déjà traitée : les boutons disparaissent. */
  readonly cliquable = input(true);

  /** Vrai pendant l'envoi d'un clic : les boutons se bloquent, un double clic n'envoie rien de plus. */
  readonly enCours = input(false);

  /** Le clic de la personne. */
  readonly decision = output<ConfirmationDemande['decision']>();

  protected readonly heureLimite = computed(() => formaterHeure(this.action().expireA));
}
