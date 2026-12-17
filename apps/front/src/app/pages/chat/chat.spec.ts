/**
 * Tests de la page du chat, avec un back simulé : nouvelle conversation à l'ouverture, envoi, réponse et cartes,
 * proposition et clic, refus du back affichés avec son texte, retour à la connexion sur un 401,
 * et aucun HTML interprété, d'où qu'il vienne.
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { ChatReponse, SessionInfo } from '@creno/shared';
import { CLAIRE, LEA, PROPOSITION, RESERVATION_BLOQUEE, RESERVATION_SALLE, SALLE_NAMUR, SORTIE_BEEZ } from '../../../donnees-de-test';
import { preferer } from '../../../test-setup';
import { TEXTE_SERVICE_INJOIGNABLE } from '../../services/api';
import { Session } from '../../services/session';
import { Chat } from './chat';

const VIDE = { status: 204, statusText: 'No Content' };

describe('Page du chat', () => {
  let fixture: ComponentFixture<Chat>;
  let page: HTMLElement;
  let back: HttpTestingController;
  let navigation: ReturnType<typeof vi.spyOn>;

  /** Ouvre la page pour une personne ; le back accepte la nouvelle conversation demandée à l'ouverture. */
  async function ouvrir(personne: SessionInfo = LEA): Promise<void> {
    TestBed.configureTestingModule({
      imports: [Chat],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    back = TestBed.inject(HttpTestingController);
    navigation = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    TestBed.inject(Session).ouvrir(personne);
    fixture = TestBed.createComponent(Chat);
    page = fixture.nativeElement as HTMLElement;
    back.expectOne('/api/conversation').flush(null, VIDE);
    await attendre();
  }

  /**
   * Laisse finir le travail lancé par la page : la réponse simulée se propage de promesse en promesse,
   * puis Angular met l'affichage à jour.
   */
  async function attendre(): Promise<void> {
    await new Promise((fin) => setTimeout(fin));
    await fixture.whenStable();
  }

  /** Tape un message et l'envoie avec le bouton. */
  async function taper(message: string): Promise<void> {
    const zone = page.querySelector('textarea')!;
    zone.value = message;
    zone.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    page.querySelector('form')!.requestSubmit();
    await fixture.whenStable();
  }

  /** Envoie un message et fait répondre le back. */
  async function echanger(message: string, reponse: ChatReponse): Promise<void> {
    await taper(message);
    back.expectOne('/api/chat').flush(reponse);
    await attendre();
  }

  function bulles(): string[] {
    return Array.from(page.querySelectorAll('.bulle')).map((b) => b.textContent!.replace(/\s+/g, ' ').trim());
  }

  function bouton(texte: string): HTMLButtonElement | undefined {
    return Array.from(page.querySelectorAll('button')).find((b) => b.textContent!.trim() === texte);
  }

  beforeEach(() => preferer({ moinsDAnimations: true }));

  afterEach(() => back.verify());

  it('à l’ouverture, une nouvelle conversation commence : le fil est vide', async () => {
    await ouvrir();
    expect(bulles()).toEqual([]);
    expect(page.querySelector('.vide')!.textContent).toContain('Demande-moi les créneaux');
  });

  it('envoi : le message part seul, « Créno écrit… » s’affiche, l’envoi est bloqué jusqu’à la réponse', async () => {
    await ouvrir();
    await taper('  Quels créneaux samedi ?  ');
    const requete = back.expectOne('/api/chat');
    expect(requete.request.body).toEqual({ message: 'Quels créneaux samedi ?' });
    expect(page.querySelector('.attente')!.textContent).toBe('Créno écrit…');
    expect(bouton('Envoyer')!.disabled).toBe(true);
    expect(page.querySelector('textarea')!.value).toBe('');

    requete.flush({ texte: 'Il reste une sortie samedi.', creneaux: [SORTIE_BEEZ], reservations: null, actionEnAttente: null });
    await attendre();
    expect(bulles()[0]).toBe('Toi : Quels créneaux samedi ?');
    expect(bulles()[1]).toContain('Il reste une sortie samedi.');
    expect(page.querySelectorAll('app-carte-creneau')).toHaveLength(1);
    expect(page.querySelector('.attente')!.textContent).toBe('');
  });

  it('un second envoi pendant l’attente ne part pas', async () => {
    await ouvrir();
    await taper('Premier');
    await taper('Second');
    back.expectOne('/api/chat').flush({ texte: 'Réponse.', creneaux: [], reservations: null, actionEnAttente: null });
    await attendre();
  });

  it('Entrée envoie le message ; Maj+Entrée ne l’envoie pas', async () => {
    await ouvrir();
    const zone = page.querySelector('textarea')!;
    zone.value = 'Bonjour';
    zone.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    zone.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }));
    back.expectNone('/api/chat');
    zone.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
    back.expectOne('/api/chat').flush({ texte: 'Salut !', creneaux: [], reservations: null, actionEnAttente: null });
    await attendre();
  });

  it('la saisie est limitée à 1 000 caractères, avec un compteur', async () => {
    await ouvrir();
    const zone = page.querySelector('textarea')!;
    expect(zone.maxLength).toBe(1000);
    zone.value = 'abc';
    zone.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(page.querySelector('#compteur')!.textContent).toBe('3 / 1000 caractères');
  });

  it('l’avertissement sur les données confidentielles reste affiché pendant la frappe', async () => {
    await ouvrir();
    const zone = page.querySelector('textarea')!;
    zone.value = 'Bonjour';
    zone.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(page.querySelector('#confidentialite')!.textContent).toBe('Ne communique jamais de données confidentielles dans le chat.');
    // Le lecteur d'écran lit l'avertissement en arrivant dans la zone.
    expect(zone.getAttribute('aria-describedby')).toContain('confidentialite');
  });

  it('aucun HTML n’est interprété, ni dans la réponse du bot ni dans le message envoyé', async () => {
    await ouvrir();
    const piege = '<img src="x" onerror="alert(1)">';
    await echanger(piege, { texte: `Voici ${piege}`, creneaux: [], reservations: null, actionEnAttente: null });
    expect(page.querySelector('img')).toBeNull();
    expect(bulles()[0]).toBe(`Toi : ${piege}`);
    expect(bulles()[1]).toContain(`Voici ${piege}`);
  });

  it('les cartes et les boutons n’apparaissent qu’une fois le texte écrit', async () => {
    preferer({ moinsDAnimations: false });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      await ouvrir();
      await echanger('Réserve la sortie', { texte: 'Voici la réservation préparée.', creneaux: [SORTIE_BEEZ], reservations: null, actionEnAttente: PROPOSITION });
      expect(page.querySelectorAll('app-carte-creneau, app-boutons-confirmation')).toHaveLength(0);
      vi.advanceTimersByTime(1500);
      await fixture.whenStable();
      expect(page.querySelectorAll('app-carte-creneau')).toHaveLength(1);
      expect(page.querySelectorAll('app-boutons-confirmation')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('clic sur « Confirmer » : l’action part au back, son résultat s’affiche, la proposition se ferme', async () => {
    await ouvrir();
    await echanger('Réserve la sortie', { texte: 'Voici la réservation préparée.', creneaux: [], reservations: null, actionEnAttente: PROPOSITION });
    bouton('Confirmer')!.click();
    await fixture.whenStable();
    const requete = back.expectOne('/api/confirmation');
    expect(requete.request.body).toEqual({ actionId: PROPOSITION.id, decision: 'confirmer' });
    expect(bouton('Confirmer')!.disabled).toBe(true);
    requete.flush({ resultat: 'effectue', texte: 'Réservé : Sortie aux Rochers de Beez.' });
    await attendre();
    expect(bulles().at(-1)).toBe('Résultat : Réservé : Sortie aux Rochers de Beez.');
    expect(bouton('Confirmer')).toBeUndefined();
    expect(page.querySelector('app-boutons-confirmation .limite')!.textContent).toBe('Proposition close.');
  });

  it('une nouvelle proposition remplace la précédente : seule la dernière garde ses boutons', async () => {
    await ouvrir();
    await echanger('Réserve la sortie', { texte: 'Première.', creneaux: [], reservations: null, actionEnAttente: PROPOSITION });
    const seconde = { ...PROPOSITION, id: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f' };
    await echanger('Plutôt l’autre', { texte: 'Seconde.', creneaux: [], reservations: null, actionEnAttente: seconde });
    const propositions = page.querySelectorAll('app-boutons-confirmation');
    expect(propositions[0]!.querySelectorAll('button')).toHaveLength(0);
    expect(propositions[1]!.querySelectorAll('button')).toHaveLength(2);
  });

  it('le serveur d’outils ne répond pas au clic (503) : le refus s’affiche, les boutons restent pour réessayer', async () => {
    await ouvrir();
    await echanger('Réserve la sortie', { texte: 'Voici.', creneaux: [], reservations: null, actionEnAttente: PROPOSITION });
    bouton('Confirmer')!.click();
    back
      .expectOne('/api/confirmation')
      .flush({ erreur: 'service_indisponible', message: 'Réessaie dans un instant.' }, { status: 503, statusText: 'Service Unavailable' });
    await attendre();
    expect(bulles().at(-1)).toBe('Refus : Réessaie dans un instant.');
    expect(bouton('Confirmer')!.disabled).toBe(false);
  });

  it('action inconnue au clic (404) : le refus s’affiche et la proposition se ferme', async () => {
    await ouvrir();
    await echanger('Réserve la sortie', { texte: 'Voici.', creneaux: [], reservations: null, actionEnAttente: PROPOSITION });
    bouton('Annuler')!.click();
    back
      .expectOne('/api/confirmation')
      .flush({ erreur: 'action_inconnue', message: 'Cette proposition n’existe pas.' }, { status: 404, statusText: 'Not Found' });
    await attendre();
    expect(bulles().at(-1)).toBe('Refus : Cette proposition n’existe pas.');
    expect(bouton('Annuler')).toBeUndefined();
  });

  it.each([
    [409, 'message_en_cours', 'Attends ma réponse avant d’envoyer un autre message.'],
    [429, 'limite_atteinte', 'Tu as atteint la limite de messages du jour.'],
    [503, 'bot_indisponible', 'Le service est indisponible.'],
  ])('refus %i du back : son texte s’affiche dans le fil', async (statut, erreur, message) => {
    await ouvrir();
    await taper('Bonjour');
    back.expectOne('/api/chat').flush({ erreur, message }, { status: statut, statusText: 'Refus' });
    await attendre();
    expect(bulles().at(-1)).toBe(`Refus : ${message}`);
    expect(bouton('Envoyer')!.disabled).toBe(true);
    expect(page.querySelector('.attente')!.textContent).toBe('');
  });

  it('back injoignable : un message générique s’affiche', async () => {
    await ouvrir();
    await taper('Bonjour');
    back.expectOne('/api/chat').error(new ProgressEvent('error'));
    await attendre();
    expect(bulles().at(-1)).toBe(`Refus : ${TEXTE_SERVICE_INJOIGNABLE}`);
  });

  it('session finie (401) : retour à la page de connexion, sans bulle', async () => {
    await ouvrir();
    await taper('Bonjour');
    back
      .expectOne('/api/chat')
      .flush({ erreur: 'non_connecte', message: 'Connecte-toi pour continuer.' }, { status: 401, statusText: 'Unauthorized' });
    await attendre();
    expect(navigation).toHaveBeenCalledWith('/connexion');
    expect(TestBed.inject(Session).personne()).toBeNull();
    expect(bulles()).toEqual(['Toi : Bonjour']);
  });

  it('« Nouvelle conversation » : le back oublie tout et le fil se vide', async () => {
    await ouvrir();
    await echanger('Bonjour', { texte: 'Salut !', creneaux: [], reservations: null, actionEnAttente: PROPOSITION });
    bouton('Nouvelle conversation')!.click();
    const requete = back.expectOne('/api/conversation');
    expect(requete.request.method).toBe('POST');
    requete.flush(null, VIDE);
    await attendre();
    expect(bulles()).toEqual([]);
  });

  it('« Nouvelle conversation » attend la fin d’un clic : son résultat n’arrive pas dans un nouveau fil', async () => {
    await ouvrir();
    await echanger('Réserve la sortie', { texte: 'Préparé.', creneaux: [], reservations: null, actionEnAttente: PROPOSITION });
    bouton('Confirmer')!.click();
    await fixture.whenStable();
    expect(bouton('Nouvelle conversation')!.disabled).toBe(true);
    back.expectOne('/api/confirmation').flush({ resultat: 'effectue', texte: 'Réservé.' });
    await attendre();
    expect(bouton('Nouvelle conversation')!.disabled).toBe(false);
  });

  it('pendant « Nouvelle conversation », aucun message ne part : il serait effacé avec l’ancien fil', async () => {
    await ouvrir();
    bouton('Nouvelle conversation')!.click();
    await fixture.whenStable();
    const requete = back.expectOne('/api/conversation');
    await taper('Bonjour');
    back.expectNone('/api/chat');
    expect(bouton('Nouvelle conversation')!.disabled).toBe(true);
    requete.flush(null, VIDE);
    await attendre();
    expect(bouton('Nouvelle conversation')!.disabled).toBe(false);
  });

  it('pour le responsable, les cartes montrent le statut', async () => {
    await ouvrir(CLAIRE);
    await echanger('Créneaux annulés ?', { texte: 'En voici un.', creneaux: [SALLE_NAMUR], reservations: null, actionEnAttente: null });
    expect(page.querySelector('app-carte-creneau .statut')!.textContent).toBe('Annulé');
  });

  it('pour un membre, les cartes ne montrent pas le statut', async () => {
    await ouvrir(LEA);
    await echanger('Créneaux jeudi ?', { texte: 'En voici un.', creneaux: [SALLE_NAMUR], reservations: null, actionEnAttente: null });
    expect(page.querySelector('app-carte-creneau')).not.toBeNull();
    expect(page.querySelector('app-carte-creneau .statut')).toBeNull();
  });

  it('les réservations rendues par le back s’affichent en cartes, une par réservation', async () => {
    await ouvrir(LEA);
    await echanger('Mes séances ?', {
      texte: 'Tu as deux séances à venir.',
      creneaux: [],
      reservations: { membreVise: null, reservations: [RESERVATION_SALLE, RESERVATION_BLOQUEE] },
      actionEnAttente: null,
    });
    const cartes = page.querySelectorAll('app-carte-reservation');
    expect(Array.from(cartes).map((carte) => carte.querySelector('h3')!.textContent)).toEqual(['Grimpe libre du samedi', 'Cours technique']);
    expect(page.querySelector('.pour')).toBeNull();
  });

  it('réservations d’un membre, pour le responsable : son nom précède les cartes', async () => {
    await ouvrir(CLAIRE);
    await echanger('Les séances de Zoé ?', {
      texte: 'Zoé a une séance à venir.',
      creneaux: [],
      reservations: { membreVise: { id: 3, nom: 'Zoé Lambert' }, reservations: [RESERVATION_SALLE] },
      actionEnAttente: null,
    });
    expect(page.querySelector('.pour')!.textContent).toBe('Réservations de Zoé Lambert');
    expect(page.querySelectorAll('app-carte-reservation')).toHaveLength(1);
  });

  it('aucune réservation à venir : pas de carte ni de nom, le texte du bot suffit', async () => {
    await ouvrir(CLAIRE);
    await echanger('Les séances de Zoé ?', {
      texte: 'Zoé n’a aucune séance à venir.',
      creneaux: [],
      reservations: { membreVise: { id: 3, nom: 'Zoé Lambert' }, reservations: [] },
      actionEnAttente: null,
    });
    expect(page.querySelector('app-carte-reservation')).toBeNull();
    expect(page.querySelector('.pour')).toBeNull();
  });
});
