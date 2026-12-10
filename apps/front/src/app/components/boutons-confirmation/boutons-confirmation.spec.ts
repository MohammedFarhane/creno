/**
 * Tests de la proposition à confirmer : résumé et avertissements écrits par le code, heure limite de Bruxelles,
 * boutons qui signalent le clic, bloqués pendant l'envoi, absents d'une proposition close.
 */
import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { PROPOSITION } from '../../../donnees-de-test';
import { BoutonsConfirmation } from './boutons-confirmation';

@Component({
  imports: [BoutonsConfirmation],
  template: `<app-boutons-confirmation
    [action]="action"
    [cliquable]="cliquable()"
    [enCours]="enCours()"
    (decision)="decisions.push($event)"
  />`,
})
class Hote {
  readonly action = PROPOSITION;
  readonly cliquable = signal(true);
  readonly enCours = signal(false);
  readonly decisions: string[] = [];
}

describe('Proposition à confirmer', () => {
  let fixture: ComponentFixture<Hote>;
  let page: HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Hote);
    page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  function bouton(texte: string): HTMLButtonElement | undefined {
    return Array.from(page.querySelectorAll('button')).find((b) => b.textContent === texte);
  }

  it('affiche le résumé, les avertissements et l’heure limite de Bruxelles', () => {
    expect(page.querySelector('.resume')!.textContent).toBe(PROPOSITION.resume);
    expect(page.querySelector('.avertissements li')!.textContent).toBe(PROPOSITION.avertissements[0]);
    expect(page.querySelector('.limite')!.textContent).toContain('Valable jusqu’à 14:32');
  });

  it('chaque bouton signale sa décision', () => {
    bouton('Confirmer')!.click();
    bouton('Annuler')!.click();
    expect(fixture.componentInstance.decisions).toEqual(['confirmer', 'annuler']);
  });

  it('pendant l’envoi d’un clic, les deux boutons sont bloqués', async () => {
    fixture.componentInstance.enCours.set(true);
    await fixture.whenStable();
    expect([bouton('Confirmer')!.disabled, bouton('Annuler')!.disabled]).toEqual([true, true]);
    bouton('Confirmer')!.click();
    expect(fixture.componentInstance.decisions).toEqual([]);
  });

  it('une proposition close garde son résumé, sans aucun bouton', async () => {
    fixture.componentInstance.cliquable.set(false);
    await fixture.whenStable();
    expect(page.querySelector('.resume')!.textContent).toBe(PROPOSITION.resume);
    expect(page.querySelectorAll('button')).toHaveLength(0);
    expect(page.querySelector('.limite')!.textContent).toBe('Proposition close.');
  });
});
