/**
 * Tests de l'en-tête commun : il montre la personne connectée et la déconnecte.
 * Une déconnexion qui échoue se voit : la personne n'est pas oubliée en silence.
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { App } from './app';
import { routes } from './app.routes';
import { exigerConnexion, exigerResponsable, Session } from './services/session';

const LEA = { nom: 'Léa Martin', profil: 'membre', niveau: 'intermediaire' } as const;

describe('En-tête commun', () => {
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let back: HttpTestingController;
  let session: Session;
  let navigation: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    back = TestBed.inject(HttpTestingController);
    session = TestBed.inject(Session);
    navigation = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(App);
    page = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => back.verify());

  /**
   * Laisse finir le travail lancé par la page : la réponse simulée se propage de promesse en promesse,
   * puis Angular met l'affichage à jour. `whenStable` seul ne suffit pas : il n'attend pas ces promesses.
   */
  async function attendre(): Promise<void> {
    await new Promise((fin) => setTimeout(fin));
    await fixture.whenStable();
  }

  function boutonDeconnexion(): HTMLButtonElement | null {
    return Array.from(page.querySelectorAll('button')).find((b) => b.textContent === 'Se déconnecter') ?? null;
  }

  it('personne de connecté : ni nom, ni lien, ni bouton de déconnexion', async () => {
    await fixture.whenStable();
    expect(page.querySelector('.personne')).toBeNull();
    expect(page.querySelector('a.lien')).toBeNull();
    expect(boutonDeconnexion()).toBeNull();
  });

  it('personne connectée, membre ou responsable : le lien fixe « Mes réservations » mène à sa page', async () => {
    for (const personne of [LEA, { nom: 'Claire Dumont', profil: 'responsable', niveau: null } as const]) {
      session.ouvrir(personne);
      await fixture.whenStable();
      const lien = page.querySelector<HTMLAnchorElement>('a.lien')!;
      expect(lien.textContent).toBe('Mes réservations');
      expect(lien.getAttribute('href')).toBe('/mon-espace');
    }
  });

  it('liens « Administration » et « Coûts » : pour le responsable seulement', async () => {
    session.ouvrir(LEA);
    await fixture.whenStable();
    const textes = () => Array.from(page.querySelectorAll('a.lien')).map((lien) => lien.textContent);
    expect(textes()).toEqual(['Mes réservations']);

    session.ouvrir({ nom: 'Claire Dumont', profil: 'responsable', niveau: null });
    await fixture.whenStable();
    expect(textes()).toEqual(['Mes réservations', 'Administration', 'Coûts']);
    expect(page.querySelectorAll('a.lien')[1]?.getAttribute('href')).toBe('/administration');
    expect(page.querySelectorAll('a.lien')[2]?.getAttribute('href')).toBe('/couts');
  });

  it('le nom « Créno », en haut à gauche, est un lien vers l’accueil', async () => {
    await fixture.whenStable();
    const marque = page.querySelector<HTMLAnchorElement>('a.marque')!;
    expect(marque.textContent).toContain('Créno');
    expect(marque.getAttribute('href')).toBe('/');
  });

  it('personne connectée : son prénom et son nom, sans son profil', async () => {
    session.ouvrir(LEA);
    await fixture.whenStable();
    expect(page.querySelector('.personne')!.textContent).toBe('Léa Martin');
  });

  it('« Se déconnecter » ferme la session au back, puis ramène à la connexion', async () => {
    session.ouvrir(LEA);
    await fixture.whenStable();
    boutonDeconnexion()!.click();
    const requete = back.expectOne('/api/deconnexion');
    expect(requete.request.method).toBe('POST');
    requete.flush(null, { status: 204, statusText: 'No Content' });
    await attendre();
    expect(session.personne()).toBeNull();
    expect(navigation).toHaveBeenCalledWith('/connexion');
  });

  it('session déjà expirée (401) : la déconnexion compte comme réussie', async () => {
    session.ouvrir(LEA);
    await fixture.whenStable();
    boutonDeconnexion()!.click();
    back
      .expectOne('/api/deconnexion')
      .flush({ erreur: 'non_connecte', message: 'Connecte-toi pour continuer.' }, { status: 401, statusText: 'Unauthorized' });
    await attendre();
    expect(session.personne()).toBeNull();
  });

  it('back injoignable : la personne reste connectée et un message le dit', async () => {
    session.ouvrir(LEA);
    await fixture.whenStable();
    boutonDeconnexion()!.click();
    back.expectOne('/api/deconnexion').error(new ProgressEvent('error'));
    await attendre();
    expect(session.personne()).toEqual(LEA);
    expect(navigation).not.toHaveBeenCalled();
    expect(page.querySelector('[role="alert"]')!.textContent).toContain('La déconnexion a échoué.');
  });
});

describe('Page « Mes réservations »', () => {
  it('réservée aux personnes connectées : la route porte la garde de connexion, comme le chat', () => {
    const route = routes.find((r) => r.path === 'mon-espace');
    expect(route?.canActivate).toEqual([exigerConnexion]);
  });

  it('connecté : la page s’ouvre à son adresse', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(Session).ouvrir(LEA);
    const harnais = await RouterTestingHarness.create();
    await harnais.navigateByUrl('/mon-espace');
    expect(TestBed.inject(Router).url).toBe('/mon-espace');
    expect(harnais.routeNativeElement?.querySelector('h1')?.textContent).toBe('Mes réservations');
  });
});

describe('Page d’administration', () => {
  it('réservée au responsable : la route porte la garde du responsable', () => {
    const route = routes.find((r) => r.path === 'administration');
    expect(route?.canActivate).toEqual([exigerResponsable]);
    expect(route?.title).toBe('Administration · Créno');
  });

  it('un membre qui tape l’adresse revient au chat', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(Session).ouvrir(LEA);
    const harnais = await RouterTestingHarness.create();
    await harnais.navigateByUrl('/administration');
    expect(TestBed.inject(Router).url).toBe('/chat');
  });
});

describe('Page « Coûts »', () => {
  it('réservée au responsable : la route porte la garde du responsable', () => {
    const route = routes.find((r) => r.path === 'couts');
    expect(route?.canActivate).toEqual([exigerResponsable]);
    expect(route?.title).toBe('Coûts · Créno');
  });

  it('un membre qui tape l’adresse revient au chat', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(Session).ouvrir(LEA);
    const harnais = await RouterTestingHarness.create();
    await harnais.navigateByUrl('/couts');
    expect(TestBed.inject(Router).url).toBe('/chat');
  });
});

describe('Accueil', () => {
  it('tant que sa page n’existe pas, l’accueil mène au chat', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(Session).ouvrir(LEA);
    const harnais = await RouterTestingHarness.create();
    await harnais.navigateByUrl('/');
    expect(TestBed.inject(Router).url).toBe('/chat');
  });
});
