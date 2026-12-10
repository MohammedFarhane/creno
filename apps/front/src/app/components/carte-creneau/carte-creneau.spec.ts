/**
 * Tests de la carte d'un créneau : chaque détail demandé par SPEC.md (« Sorties »), la météo pour l'extérieur
 * seulement, le statut pour le responsable seulement, et « Complet » quand il ne reste aucune place.
 */
import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { CreneauAffiche } from '@creno/shared';
import { SALLE_NAMUR, SORTIE_BEEZ } from '../../../donnees-de-test';
import { CarteCreneau } from './carte-creneau';

@Component({
  imports: [CarteCreneau],
  template: `<app-carte-creneau [creneau]="creneau()" [afficherStatut]="responsable()" />`,
})
class Hote {
  readonly creneau = signal<CreneauAffiche>(SORTIE_BEEZ);
  readonly responsable = signal(false);
}

describe('Carte d’un créneau', () => {
  let fixture: ComponentFixture<Hote>;

  async function afficher(creneau: CreneauAffiche, responsable = false): Promise<HTMLElement> {
    fixture = TestBed.createComponent(Hote);
    fixture.componentInstance.creneau.set(creneau);
    fixture.componentInstance.responsable.set(responsable);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  /** Le texte d'un détail, d'après son intitulé. */
  function detail(carte: HTMLElement, intitule: string): string | undefined {
    const ligne = Array.from(carte.querySelectorAll('dl > div')).find((d) => d.querySelector('dt')?.textContent === intitule);
    return ligne?.querySelector('dd')?.textContent?.replace(/\s+/g, ' ').trim();
  }

  it('montre titre, date et horaires de Bruxelles, type, lieu, niveau et places', async () => {
    const carte = await afficher(SORTIE_BEEZ);
    expect(carte.querySelector('h3')!.textContent).toBe('Sortie aux Rochers de Beez');
    expect(carte.querySelector('.quand')!.textContent).toBe('samedi 12 décembre, 10:00 – 16:00');
    expect(detail(carte, 'Type')).toBe('Sortie');
    expect(detail(carte, 'Lieu')).toBe('Rochers de Beez, Falaise (extérieur)');
    expect(detail(carte, 'Niveau requis')).toBe('Intermédiaire');
    expect(detail(carte, 'Places restantes')).toBe('8');
  });

  it('en extérieur : le verdict météo du serveur, le critère en cause et les prévisions', async () => {
    const carte = await afficher(SORTIE_BEEZ);
    expect(detail(carte, 'Météo')).toBe(
      'Météo à risque (Pluie sur les 24 h précédentes) ' +
        '5 à 8,4 °C · pluie 0 mm (3,2 mm les 24 h avant) · humidité 85 % au plus · vent 20 km/h au plus',
    );
  });

  it('en salle : pas de météo ; aucune place : « Complet »', async () => {
    const carte = await afficher(SALLE_NAMUR);
    expect(detail(carte, 'Météo')).toBeUndefined();
    expect(detail(carte, 'Lieu')).toBe('Namur, Salle (intérieur)');
    expect(detail(carte, 'Places restantes')).toBe('Complet');
  });

  it('pour un membre, le statut n’apparaît pas', async () => {
    const carte = await afficher(SALLE_NAMUR);
    expect(carte.querySelector('.statut')).toBeNull();
  });

  it('pour le responsable, le statut est affiché de façon visible', async () => {
    const carte = await afficher(SALLE_NAMUR, true);
    expect(carte.querySelector('.statut')!.textContent).toBe('Annulé');
    expect(carte.querySelector('.carte')!.classList).toContain('annule');
  });
});
