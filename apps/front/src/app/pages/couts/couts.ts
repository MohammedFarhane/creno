/**
 * Page « Coûts » (`/couts`), réservée au responsable (sous-étape 2.8) : le coût du jour face au plafond, puis ce
 * que les appels au modèle ont consommé, jour par jour, sur 7 jours qui finissent aujourd'hui ou plus tôt.
 * SPEC.md, « Sur les pages » (décisions du 15 décembre 2026). Tous les chiffres viennent du back.
 */
import { Component, computed, inject, signal } from '@angular/core';
import type { CoutsReponse } from '@creno/shared';
import { formaterDollars, formaterJour, formaterNombre } from '../../format';
import { ajouterJours, aujourdhui } from '../../jours';
import { Api, ErreurApi, TEXTE_SERVICE_INJOIGNABLE } from '../../services/api';
import { Session } from '../../services/session';

@Component({
  selector: 'app-couts',
  templateUrl: './couts.html',
  styleUrl: './couts.css',
})
export class Couts {
  private readonly api = inject(Api);
  private readonly session = inject(Session);

  /** Le dernier jour de la semaine la plus récente : aujourd'hui, lu une fois à l'ouverture. */
  private readonly dernierJour = aujourdhui();

  /** La semaine affichée : 0 pour celle qui finit aujourd'hui, 1 pour celle d'avant… jamais moins de 0. */
  protected readonly semainesEnArriere = signal(0);

  /** Dernier et premier jour de la semaine affichée, compris, au format AAAA-MM-JJ. */
  private readonly au = computed(() => ajouterJours(this.dernierJour, -7 * this.semainesEnArriere()));
  private readonly du = computed(() => ajouterJours(this.au(), -6));

  /** « Du mercredi 9 décembre au mardi 15 décembre ». */
  protected readonly periode = computed(() => `Du ${formaterJour(this.du())} au ${formaterJour(this.au())}`);

  /** La réponse du back pour la semaine affichée, ou `null` pendant la lecture. */
  protected readonly couts = signal<CoutsReponse | null>(null);

  /** Message écrit par le back quand la lecture échoue, ou chaîne vide. */
  protected readonly erreur = signal('');

  /** Vrai pendant la lecture : les boutons de semaine attendent, pour qu'une réponse lente n'en écrase pas une autre. */
  protected readonly chargement = computed(() => this.couts() === null && this.erreur() === '');

  // Les fonctions de mise en forme, pour le gabarit HTML.
  protected readonly formaterDollars = formaterDollars;
  protected readonly formaterJour = formaterJour;
  protected readonly formaterNombre = formaterNombre;

  constructor() {
    void this.charger();
  }

  /** Recule d'une semaine dans le passé. */
  protected async semainePrecedente(): Promise<void> {
    this.semainesEnArriere.update((nombre) => nombre + 1);
    await this.charger();
  }

  /** Avance d'une semaine. Le bouton est désactivé sur la semaine d'aujourd'hui : la page ne va jamais dans le futur. */
  protected async semaineSuivante(): Promise<void> {
    this.semainesEnArriere.update((nombre) => nombre - 1);
    await this.charger();
  }

  /** Lit les chiffres de la semaine affichée. */
  private async charger(): Promise<void> {
    this.couts.set(null);
    this.erreur.set('');
    try {
      this.couts.set(await this.api.couts(this.du(), this.au()));
    } catch (echec) {
      // Une session finie (401) ramène à la connexion ; tout autre échec montre le texte du back.
      if (echec instanceof ErreurApi && echec.statut === 401) {
        await this.session.terminer();
        return;
      }
      this.erreur.set(echec instanceof ErreurApi ? echec.message : TEXTE_SERVICE_INJOIGNABLE);
    }
  }
}
