/**
 * Page « Mes réservations » (`/mon-espace`), en lecture seule : le niveau de la personne, ou « Responsable », puis
 * ses réservations dont la séance n'est pas terminée, en cartes, sans rien sur l'annulation.
 * SPEC.md, « Sur les pages » (décisions du 14 décembre 2026). Le changement de mot de passe arrive à l'étape 5.
 */
import { Component, computed, inject, signal } from '@angular/core';
import { LIBELLES_NIVEAU, type ReservationAffichee } from '@creno/shared';
import { CarteReservation } from '../../components/carte-reservation/carte-reservation';
import { Api, ErreurApi, TEXTE_SERVICE_INJOIGNABLE } from '../../services/api';
import { Session } from '../../services/session';

@Component({
  selector: 'app-mon-espace',
  imports: [CarteReservation],
  templateUrl: './mon-espace.html',
  styleUrl: './mon-espace.css',
})
export class MonEspace {
  private readonly api = inject(Api);
  private readonly session = inject(Session);

  /** Les réservations lues, ou `null` tant qu'elles ne sont pas arrivées. */
  protected readonly reservations = signal<readonly ReservationAffichee[] | null>(null);

  /** Message écrit par le back quand la lecture échoue, ou chaîne vide. */
  protected readonly erreur = signal('');

  /** « Niveau : Intermédiaire » pour un membre ; « Responsable » pour le responsable, qui n'a pas de niveau. */
  protected readonly niveau = computed(() => {
    const personne = this.session.personne();
    if (personne === null || personne.niveau === null) {
      return 'Responsable';
    }
    return `Niveau : ${LIBELLES_NIVEAU[personne.niveau]}`;
  });

  constructor() {
    void this.charger();
  }

  /** Lit les réservations au back. Une session finie (401) ramène à la connexion ; tout autre échec s'affiche. */
  private async charger(): Promise<void> {
    try {
      this.reservations.set((await this.api.monEspace()).reservations);
    } catch (echec) {
      if (echec instanceof ErreurApi && echec.statut === 401) {
        await this.session.terminer();
        return;
      }
      this.erreur.set(echec instanceof ErreurApi ? echec.message : TEXTE_SERVICE_INJOIGNABLE);
    }
  }
}
