/**
 * Tests de l'état de connexion et des gardes des pages réservées.
 * Les gardes ne protègent rien (le back vérifie chaque appel) : on vérifie qu'elles mènent à la bonne page.
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter, type ActivatedRouteSnapshot, type RouterStateSnapshot } from '@angular/router';
import { Session, exigerConnexion, exigerResponsable } from './session';

const LEA = { nom: 'Léa Martin', profil: 'membre', niveau: 'intermediaire' } as const;
const CLAIRE = { nom: 'Claire Dumont', profil: 'responsable', niveau: null } as const;

describe('Session et garde des pages réservées', () => {
  let session: Session;
  let back: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    session = TestBed.inject(Session);
    back = TestBed.inject(HttpTestingController);
  });

  afterEach(() => back.verify());

  /** Lance une garde comme le ferait le routeur ; par défaut, celle des personnes connectées. */
  function garde(laGarde = exigerConnexion): Promise<boolean | UrlTree> {
    return TestBed.runInInjectionContext(
      () => laGarde({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot) as Promise<boolean | UrlTree>,
    );
  }

  it('personne déjà connue : la page s’ouvre sans appeler le back', async () => {
    session.ouvrir(LEA);
    expect(await garde()).toBe(true);
  });

  it('après un rechargement : la garde demande au back, puis retient la personne', async () => {
    const resultat = garde();
    back.expectOne('/api/session').flush(LEA);
    expect(await resultat).toBe(true);
    expect(session.personne()).toEqual(LEA);
  });

  it('personne de connecté : direction la page de connexion', async () => {
    const resultat = garde();
    back
      .expectOne('/api/session')
      .flush({ erreur: 'non_connecte', message: 'Connecte-toi pour continuer.' }, { status: 401, statusText: 'Unauthorized' });
    expect(String(await resultat)).toBe('/connexion');
    expect(session.personne()).toBeNull();
  });

  it('back injoignable : direction la page de connexion, qui affichera l’erreur à l’envoi', async () => {
    const resultat = garde();
    back.expectOne('/api/session').error(new ProgressEvent('error'));
    expect(String(await resultat)).toBe('/connexion');
  });

  describe('page d’administration', () => {
    it('responsable : la page s’ouvre', async () => {
      session.ouvrir(CLAIRE);
      expect(await garde(exigerResponsable)).toBe(true);
    });

    it('membre : direction le chat', async () => {
      session.ouvrir(LEA);
      expect(String(await garde(exigerResponsable))).toBe('/chat');
    });

    it('après un rechargement : la garde demande au back qui est connecté, puis décide', async () => {
      const resultat = garde(exigerResponsable);
      back.expectOne('/api/session').flush(LEA);
      expect(String(await resultat)).toBe('/chat');
      expect(session.personne()).toEqual(LEA);
    });

    it('personne de connecté : direction la page de connexion', async () => {
      const resultat = garde(exigerResponsable);
      back
        .expectOne('/api/session')
        .flush({ erreur: 'non_connecte', message: 'Connecte-toi pour continuer.' }, { status: 401, statusText: 'Unauthorized' });
      expect(String(await resultat)).toBe('/connexion');
    });
  });

  it('terminer : oublie la personne et ramène à la page de connexion', async () => {
    const routeur = TestBed.inject(Router);
    const navigation = vi.spyOn(routeur, 'navigateByUrl').mockResolvedValue(true);
    session.ouvrir(LEA);
    await session.terminer();
    expect(session.personne()).toBeNull();
    expect(navigation).toHaveBeenCalledWith('/connexion');
  });
});
