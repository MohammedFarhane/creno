/**
 * Tests de la carte d'une réservation : chaque détail demandé par SPEC.md (« Dans le chat »), « Annulable »
 * ou la raison écrite par le serveur d'outils, et l'inscription d'office montrée seulement quand c'en est une.
 */
import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { ReservationAffichee } from '@creno/shared';
import { RESERVATION_BLOQUEE, RESERVATION_SALLE } from '../../../donnees-de-test';
import { CarteReservation } from './carte-reservation';

@Component({
  imports: [CarteReservation],
  template: `<app-carte-reservation [reservation]="reservation()" />`,
})
class Hote {
  readonly reservation = signal<ReservationAffichee>(RESERVATION_SALLE);
}

describe('Carte d’une réservation', () => {
  let fixture: ComponentFixture<Hote>;

  async function afficher(reservation: ReservationAffichee): Promise<HTMLElement> {
    fixture = TestBed.createComponent(Hote);
    fixture.componentInstance.reservation.set(reservation);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  /** Le texte d'un détail, d'après son intitulé. */
  function detail(carte: HTMLElement, intitule: string): string | undefined {
    const ligne = Array.from(carte.querySelectorAll('dl > div')).find((d) => d.querySelector('dt')?.textContent === intitule);
    return ligne?.querySelector('dd')?.textContent?.replace(/\s+/g, ' ').trim();
  }

  it('montre titre, date et horaires de Bruxelles, type et lieu ; annulable', async () => {
    const carte = await afficher(RESERVATION_SALLE);
    expect(carte.querySelector('h3')!.textContent).toBe('Grimpe libre du samedi');
    expect(carte.querySelector('.quand')!.textContent).toBe('samedi 19 décembre, 10:00 – 12:00');
    expect(detail(carte, 'Type')).toBe('Séance libre');
    expect(detail(carte, 'Lieu')).toBe('Liège, Salle');
    expect(detail(carte, 'Annulation')).toBe('Annulable');
    expect(detail(carte, 'Inscription')).toBeUndefined();
    expect(carte.querySelector('.bloquee')).toBeNull();
  });

  it('plus annulable : la raison du serveur d’outils, mise en avant ; inscription d’office signalée', async () => {
    const carte = await afficher(RESERVATION_BLOQUEE);
    expect(detail(carte, 'Annulation')).toBe('Attention : la séance a déjà commencé, elle ne peut plus être annulée.');
    expect(detail(carte, 'Inscription')).toBe("Inscription d'office");
    expect(carte.querySelector('.bloquee')).not.toBeNull();
  });

  it('plus annulable sans remarque : « Plus annulable », jamais une case vide', async () => {
    const carte = await afficher({ ...RESERVATION_BLOQUEE, remarque: null });
    expect(detail(carte, 'Annulation')).toBe('Plus annulable');
  });
});
