/**
 * Tests du formulaire d'un créneau : en ajout, chaque champ est exigé et rendu, numéros compris ; en modification,
 * il part vide, rappelle le créneau, et ne rend que les champs remplis. SPEC.md, « Sur les pages ».
 */
import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { CreneauAffiche, LieuAffiche } from '@creno/shared';
import { SALLE_NAMUR, SORTIE_BEEZ } from '../../../donnees-de-test';
import { FormulaireCreneau, type ChampsSaisis } from './formulaire-creneau';

const LIEUX: LieuAffiche[] = [
  { id: 4, site: 'Namur', espace: 'salle', exterieur: false },
  { id: 9, site: 'Rochers de Beez', espace: 'falaise', exterieur: true },
];

@Component({
  imports: [FormulaireCreneau],
  template: `<app-formulaire-creneau
    [lieux]="lieux"
    [creneau]="creneau()"
    [enCours]="enCours()"
    (envoi)="envois.push($event)"
    (fermeture)="fermetures = fermetures + 1"
  />`,
})
class Hote {
  readonly lieux = LIEUX;
  readonly creneau = signal<CreneauAffiche | null>(null);
  readonly enCours = signal(false);
  readonly envois: ChampsSaisis[] = [];
  fermetures = 0;
}

describe('Formulaire d’un créneau', () => {
  let fixture: ComponentFixture<Hote>;
  let page: HTMLElement;

  async function afficher(creneau: CreneauAffiche | null): Promise<void> {
    fixture = TestBed.createComponent(Hote);
    fixture.componentInstance.creneau.set(creneau);
    page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  /** Donne une valeur à un champ, d'après son nom de paramètre. */
  function remplir(nom: string, valeur: string): void {
    const champ = page.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${nom}"]`);
    if (champ === null) {
      throw new Error(`Aucun champ « ${nom} »`);
    }
    champ.value = valeur;
  }

  function envoyer(): void {
    page.querySelector('form')!.requestSubmit();
  }

  it('ajout : chaque champ est exigé ; les champs rendus portent les noms des paramètres, numéros en nombres', async () => {
    await afficher(null);
    expect(page.querySelector('h2')!.textContent).toBe('Ajouter un créneau');
    const champs = Array.from(page.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[name]'));
    expect(champs.map((champ) => champ.name)).toEqual([
      'titre',
      'type',
      'lieuId',
      'jour',
      'heureDebut',
      'heureFin',
      'niveauRequis',
      'nombrePlaces',
    ]);
    expect(champs.every((champ) => champ.required)).toBe(true);

    remplir('titre', '  Cours du soir  ');
    remplir('type', 'cours');
    remplir('lieuId', '4');
    remplir('jour', '2026-12-21');
    remplir('heureDebut', '18:00');
    remplir('heureFin', '20:00');
    remplir('niveauRequis', 'debutant');
    remplir('nombrePlaces', '6');
    envoyer();
    expect(fixture.componentInstance.envois).toEqual([
      {
        titre: 'Cours du soir',
        type: 'cours',
        lieuId: 4,
        jour: '2026-12-21',
        heureDebut: '18:00',
        heureFin: '20:00',
        niveauRequis: 'debutant',
        nombrePlaces: 6,
      },
    ]);
  });

  it('les lieux s’affichent avec leur site et leur espace', async () => {
    await afficher(null);
    const options = Array.from(page.querySelectorAll('select[name="lieuId"] option')).map((option) => option.textContent);
    expect(options).toEqual(['Choisis un lieu', 'Namur, Salle', 'Rochers de Beez, Falaise']);
  });

  it('modification : rappelle le créneau, rien n’est exigé, seuls les champs remplis sont rendus', async () => {
    await afficher(SORTIE_BEEZ);
    expect(page.querySelector('h2')!.textContent).toBe('Modifier « Sortie aux Rochers de Beez »');
    expect(page.querySelector('.rappel')!.textContent).toContain('samedi 12 décembre, 10:00 – 16:00, Rochers de Beez, Falaise');
    expect(page.querySelector('[required]')).toBeNull();
    expect(page.querySelector('select[name="type"] option')!.textContent).toBe('Inchangé');

    remplir('nombrePlaces', '12');
    remplir('heureFin', '17:00');
    envoyer();
    expect(fixture.componentInstance.envois).toEqual([{ heureFin: '17:00', nombrePlaces: 12 }]);
  });

  it('un autre créneau à modifier : le formulaire repart vide', async () => {
    await afficher(SORTIE_BEEZ);
    remplir('titre', 'Tapé pour Beez');
    fixture.componentInstance.creneau.set(SALLE_NAMUR);
    await fixture.whenStable();
    expect(page.querySelector<HTMLInputElement>('[name="titre"]')!.value).toBe('');
  });

  it('pendant la vérification : bouton bloqué, un second envoi ne part pas', async () => {
    await afficher(SORTIE_BEEZ);
    fixture.componentInstance.enCours.set(true);
    await fixture.whenStable();
    const bouton = page.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(bouton.disabled).toBe(true);
    expect(bouton.textContent).toBe('Vérification…');
    envoyer();
    expect(fixture.componentInstance.envois).toEqual([]);
  });

  it('« Fermer » prévient la page', async () => {
    await afficher(null);
    Array.from(page.querySelectorAll('button')).find((bouton) => bouton.textContent === 'Fermer')!.click();
    expect(fixture.componentInstance.fermetures).toBe(1);
  });
});
