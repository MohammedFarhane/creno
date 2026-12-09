/**
 * Test de l'essai du code partagé : le composant affiche des valeurs venues de @creno/shared
 * et le schéma Zod partagé fonctionne dans l'environnement du navigateur simulé (jsdom).
 */
import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App (essai du code partagé)', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  async function afficher(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('affiche les libellés des niveaux venus du paquet partagé', async () => {
    const page = await afficher();
    const niveaux = Array.from(page.querySelectorAll('.niveaux li')).map((li) => li.textContent?.trim());
    expect(niveaux).toEqual(['Débutant', 'Intermédiaire', 'Professionnel']);
  });

  it('affiche la longueur maximale lue dans le settings.ts partagé', async () => {
    const page = await afficher();
    expect(page.querySelector('.max')?.textContent).toContain('1000 caractères');
  });

  it('valide un message avec le schéma Zod partagé', async () => {
    const page = await afficher();
    expect(page.querySelector('.zod')?.textContent).toContain(': oui');
  });
});
