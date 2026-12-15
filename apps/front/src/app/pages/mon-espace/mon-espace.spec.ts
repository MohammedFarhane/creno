/**
 * Tests de la page « Mes réservations » : le niveau ou « Responsable », une carte par réservation sans rien sur
 * l'annulation, la page vide, les échecs du back. SPEC.md, « Sur les pages » (décisions du 14 décembre 2026).
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { SessionInfo } from '@creno/shared';
import { CLAIRE, LEA, RESERVATION_BLOQUEE, RESERVATION_SALLE } from '../../../donnees-de-test';
import { TEXTE_REPONSE_INATTENDUE } from '../../services/api';
import { Session } from '../../services/session';
import { MonEspace } from './mon-espace';

describe('Page « Mes réservations »', () => {
  let fixture: ComponentFixture<MonEspace>;
  let page: HTMLElement;
  let back: HttpTestingController;
  let navigation: ReturnType<typeof vi.spyOn>;

  /** Ouvre la page pour une personne. La lecture des réservations reste en attente : chaque test y répond. */
  async function ouvrir(personne: SessionInfo = LEA): Promise<void> {
    TestBed.configureTestingModule({
      imports: [MonEspace],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    back = TestBed.inject(HttpTestingController);
    navigation = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    TestBed.inject(Session).ouvrir(personne);
    fixture = TestBed.createComponent(MonEspace);
    page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  /** Laisse la réponse simulée se propager de promesse en promesse, puis Angular met l'affichage à jour. */
  async function attendre(): Promise<void> {
    await new Promise((fin) => setTimeout(fin));
    await fixture.whenStable();
  }

  afterEach(() => back.verify());

  it('membre : son niveau, puis une carte par réservation, sans rien sur l’annulation', async () => {
    await ouvrir(LEA);
    expect(page.querySelector('h1')!.textContent).toBe('Mes réservations');
    expect(page.querySelector('.niveau')!.textContent).toBe('Niveau : Intermédiaire');
    expect(page.querySelector('[role="status"]')!.textContent).toContain('Chargement');
    // Le message d'erreur est déjà dans la page, vide : un lecteur d'écran annoncera son remplissage.
    expect(page.querySelector('[role="alert"]')!.textContent).toBe('');

    const requete = back.expectOne('/api/mon-espace');
    expect(requete.request.method).toBe('GET');
    expect(requete.request.body).toBeNull();
    requete.flush({ reservations: [RESERVATION_BLOQUEE, RESERVATION_SALLE] });
    await attendre();

    const titres = Array.from(page.querySelectorAll('app-carte-reservation h3')).map((titre) => titre.textContent);
    expect(titres).toEqual([RESERVATION_BLOQUEE.titre, RESERVATION_SALLE.titre]);
    expect(page.textContent).not.toMatch(/annul/i);
    expect(page.querySelector('.bloquee')).toBeNull();
    expect(page.querySelector('button, input, textarea')).toBeNull();
  });

  it('responsable : « Responsable » à la place du niveau', async () => {
    await ouvrir(CLAIRE);
    back.expectOne('/api/mon-espace').flush({ reservations: [] });
    await attendre();
    expect(page.querySelector('.niveau')!.textContent).toBe('Responsable');
  });

  it('aucune réservation : une phrase, pas de carte', async () => {
    await ouvrir();
    back.expectOne('/api/mon-espace').flush({ reservations: [] });
    await attendre();
    expect(page.querySelector('.vide')!.textContent).toBe("Tu n'as aucune réservation en cours ou à venir.");
    expect(page.querySelector('app-carte-reservation')).toBeNull();
  });

  it('serveur d’outils en panne (503) : le texte du back s’affiche', async () => {
    await ouvrir();
    back
      .expectOne('/api/mon-espace')
      .flush(
        { erreur: 'service_indisponible', message: 'Tes réservations ne peuvent pas être affichées pour le moment.' },
        { status: 503, statusText: 'Service Unavailable' },
      );
    await attendre();
    expect(page.querySelector('[role="alert"]')!.textContent).toBe('Tes réservations ne peuvent pas être affichées pour le moment.');
    expect(page.querySelector('app-carte-reservation')).toBeNull();
    // Une erreur remplace le chargement : les deux ne s'affichent jamais ensemble.
    expect(page.querySelector('[role="status"]')).toBeNull();
  });

  it('réponse au mauvais format : refusée, message générique, aucune carte', async () => {
    await ouvrir();
    back.expectOne('/api/mon-espace').flush({ reservations: [RESERVATION_SALLE], membreVise: null });
    await attendre();
    expect(page.querySelector('[role="alert"]')!.textContent).toBe(TEXTE_REPONSE_INATTENDUE);
    expect(page.querySelector('app-carte-reservation')).toBeNull();
  });

  it('session finie (401) : retour à la connexion', async () => {
    await ouvrir();
    back
      .expectOne('/api/mon-espace')
      .flush({ erreur: 'non_connecte', message: 'Connecte-toi pour continuer.' }, { status: 401, statusText: 'Unauthorized' });
    await attendre();
    expect(TestBed.inject(Session).personne()).toBeNull();
    expect(navigation).toHaveBeenCalledWith('/connexion');
  });
});
