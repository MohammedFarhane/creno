/**
 * Tests du texte qui s'écrit lettre par lettre : il finit toujours par le texte complet en 1,5 s au plus,
 * s'affiche d'un coup si le système demande moins d'animations, et reste lisible d'un bloc par les lecteurs d'écran.
 */
import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { preferer } from '../../../test-setup';
import { TexteProgressif } from './texte-progressif';

@Component({
  imports: [TexteProgressif],
  template: `<app-texte-progressif [texte]="texte()" (fini)="fini.set(fini() + 1)" />`,
})
class Hote {
  readonly texte = signal('');
  readonly fini = signal(0);
}

describe('Texte qui s’écrit lettre par lettre', () => {
  let fixture: ComponentFixture<Hote>;

  async function afficher(texte: string): Promise<void> {
    fixture = TestBed.createComponent(Hote);
    fixture.componentInstance.texte.set(texte);
    await fixture.whenStable();
  }

  function visible(): string {
    return fixture.nativeElement.querySelector('.anime').textContent;
  }

  function pourLecteurs(): string {
    return fixture.nativeElement.querySelector('.visuellement-cache').textContent;
  }

  afterEach(() => vi.useRealTimers());

  it('le texte apparaît peu à peu, puis en entier, et la fin n’est signalée qu’une fois', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const texte = 'Salut Léa ! Il reste 3 places samedi.';
    await afficher(texte);
    vi.advanceTimersByTime(60);
    await fixture.whenStable();
    expect(visible().length).toBeGreaterThan(0);
    expect(visible().length).toBeLessThan(texte.length);
    expect(fixture.componentInstance.fini()).toBe(0);

    vi.advanceTimersByTime(1500);
    await fixture.whenStable();
    expect(visible()).toBe(texte);
    expect(fixture.componentInstance.fini()).toBe(1);
  });

  it('un très long texte s’écrit aussi en 1,5 s au plus', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const texte = 'a'.repeat(1000);
    await afficher(texte);
    vi.advanceTimersByTime(1500);
    await fixture.whenStable();
    expect(visible()).toBe(texte);
  });

  it('les lecteurs d’écran ont le texte complet dès le début, et la partie animée leur est cachée', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await afficher('Bonjour !');
    expect(pourLecteurs()).toBe('Bonjour !');
    expect(fixture.nativeElement.querySelector('.anime').getAttribute('aria-hidden')).toBe('true');
  });

  it('si le système demande moins d’animations, le texte s’affiche d’un coup', async () => {
    preferer({ moinsDAnimations: true });
    await afficher('Bonjour !');
    expect(visible()).toBe('Bonjour !');
    expect(fixture.componentInstance.fini()).toBe(1);
  });
});
