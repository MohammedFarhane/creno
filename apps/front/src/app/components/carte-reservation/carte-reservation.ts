/**
 * Carte d'une réservation, affichée sous la réponse du bot (SPEC.md, « Sorties », « Dans le chat » ; décision du
 * 14 décembre 2026). Toutes les valeurs viennent du serveur d'outils, jamais du texte du modèle : c'est le code
 * qui dit si la réservation peut encore être annulée, et pourquoi elle ne le peut plus.
 */
import { Component, computed, input } from '@angular/core';
import { LIBELLES_ESPACE, LIBELLES_ORIGINE_RESERVATION, LIBELLES_TYPE_CRENEAU, type ReservationAffichee } from '@creno/shared';
import { formaterPlage } from '../../format';

@Component({
  selector: 'app-carte-reservation',
  templateUrl: './carte-reservation.html',
  styleUrl: './carte-reservation.css',
})
export class CarteReservation {
  /** La réservation, telle que `mes_reservations` l'a rendue. */
  readonly reservation = input.required<ReservationAffichee>();

  protected readonly libelles = {
    type: LIBELLES_TYPE_CRENEAU,
    espace: LIBELLES_ESPACE,
    origine: LIBELLES_ORIGINE_RESERVATION,
  };

  protected readonly quand = computed(() => formaterPlage(this.reservation().debut, this.reservation().fin));

  /** « Annulable », ou la raison donnée par le serveur d'outils quand elle ne l'est plus. */
  protected readonly annulation = computed(() => {
    const reservation = this.reservation();
    if (reservation.annulable) {
      return 'Annulable';
    }
    return reservation.remarque ?? 'Plus annulable';
  });
}
