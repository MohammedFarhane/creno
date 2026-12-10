/**
 * Tests de la page de connexion : champs prêts pour le gestionnaire de mots de passe, envoi au back,
 * affichage de son message d'erreur, aucun second envoi pendant le premier.
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TEXTE_SERVICE_INJOIGNABLE } from '../../services/api';
import { Session } from '../../services/session';
import { Connexion } from './connexion';

const LEA = { nom: 'Léa Martin', profil: 'membre', niveau: 'intermediaire' } as const;

describe('Page de connexion', () => {
  let fixture: ComponentFixture<Connexion>;
  let page: HTMLElement;
  let back: HttpTestingController;
  let navigation: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [Connexion],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    back = TestBed.inject(HttpTestingController);
    navigation = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(Connexion);
    page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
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

  function champ(id: string): HTMLInputElement {
    return page.querySelector<HTMLInputElement>(`#${id}`)!;
  }

  /** Remplit le formulaire et l'envoie comme le ferait un clic sur « Se connecter ». */
  async function envoyer(email: string, motDePasse: string): Promise<void> {
    champ('email').value = email;
    champ('mot-de-passe').value = motDePasse;
    page.querySelector('form')!.requestSubmit();
    await fixture.whenStable();
  }

  function erreurAffichee(): string {
    return page.querySelector('[role="alert"]')!.textContent!.trim();
  }

  it('chaque champ a son étiquette et la valeur autocomplete attendue par les gestionnaires de mots de passe', () => {
    expect(champ('email').labels![0]!.textContent).toBe('E-mail');
    expect([champ('email').type, champ('email').autocomplete, champ('email').required]).toEqual(['email', 'username', true]);
    expect(champ('mot-de-passe').labels![0]!.textContent).toBe('Mot de passe');
    expect([champ('mot-de-passe').type, champ('mot-de-passe').autocomplete, champ('mot-de-passe').required]).toEqual([
      'password',
      'current-password',
      true,
    ]);
  });

  it('le navigateur bloque l’envoi d’un champ vide ou d’un e-mail mal formé : rien ne part au back', async () => {
    await envoyer('', 'secret');
    await envoyer('pas-un-email', 'secret');
    back.expectNone('/api/connexion');
    // Le formulaire n'a même pas été envoyé : la page n'a rien eu à signaler.
    expect(erreurAffichee()).toBe('');
    expect(champ('email').validity.typeMismatch).toBe(true);
  });

  it('connexion réussie : la personne est retenue et la page du chat s’ouvre', async () => {
    await envoyer('lea@club.example', 'secret');
    const requete = back.expectOne('/api/connexion');
    expect(requete.request.body).toEqual({ email: 'lea@club.example', motDePasse: 'secret' });
    requete.flush(LEA);
    await attendre();
    expect(TestBed.inject(Session).personne()).toEqual(LEA);
    expect(navigation).toHaveBeenCalledWith('/chat');
    expect(erreurAffichee()).toBe('');
  });

  it('identifiants refusés : le message du back s’affiche tel quel, la page reste ouverte', async () => {
    await envoyer('lea@club.example', 'faux');
    back
      .expectOne('/api/connexion')
      .flush(
        { erreur: 'identifiants_refuses', message: 'E-mail ou mot de passe incorrect.' },
        { status: 401, statusText: 'Unauthorized' },
      );
    await attendre();
    expect(erreurAffichee()).toBe('E-mail ou mot de passe incorrect.');
    expect(TestBed.inject(Session).personne()).toBeNull();
    expect(navigation).not.toHaveBeenCalled();
  });

  it('back injoignable : un message générique s’affiche', async () => {
    await envoyer('lea@club.example', 'secret');
    back.expectOne('/api/connexion').error(new ProgressEvent('error'));
    await attendre();
    expect(erreurAffichee()).toBe(TEXTE_SERVICE_INJOIGNABLE);
  });

  it('un second envoi pendant le premier est ignoré', async () => {
    champ('email').value = 'lea@club.example';
    champ('mot-de-passe').value = 'secret';
    page.querySelector('form')!.requestSubmit();
    page.querySelector('form')!.requestSubmit();
    await fixture.whenStable();
    expect(page.querySelector('button[type="submit"]')!.textContent).toBe('Connexion en cours…');
    back.expectOne('/api/connexion').flush(LEA);
    await attendre();
  });

  it('la case « Afficher le mot de passe » montre puis cache le mot de passe', async () => {
    const caseAfficher = champ('afficher-mot-de-passe');
    caseAfficher.click();
    await fixture.whenStable();
    expect(champ('mot-de-passe').type).toBe('text');
    caseAfficher.click();
    await fixture.whenStable();
    expect(champ('mot-de-passe').type).toBe('password');
  });
});
