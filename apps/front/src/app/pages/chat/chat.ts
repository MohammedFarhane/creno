/**
 * Page du chat (SPEC.md, « Sorties », « Validation humaine » et « Gestion des erreurs et limites d'exécution »).
 * Elle envoie les messages au back et affiche le fil : messages, réponses du bot, cartes des créneaux et des réservations,
 * propositions à confirmer, résultats des clics et refus. Elle ne décide rien : le back et le serveur d'outils décident.
 * Chaque ouverture de la page commence une nouvelle conversation : ce qui est affiché correspond toujours à ce que le bot sait.
 */
import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  signal,
  viewChildren,
  type WritableSignal,
} from '@angular/core';
import {
  MESSAGE_MAX_CARACTERES,
  type ChatReponse,
  type ConfirmationDemande,
  type ConfirmationReponse,
} from '@creno/shared';
import { BoutonsConfirmation } from '../../components/boutons-confirmation/boutons-confirmation';
import { CarteCreneau } from '../../components/carte-creneau/carte-creneau';
import { CarteReservation } from '../../components/carte-reservation/carte-reservation';
import { TexteProgressif } from '../../components/texte-progressif/texte-progressif';
import { Api, ErreurApi, TEXTE_SERVICE_INJOIGNABLE } from '../../services/api';
import { Session } from '../../services/session';

/**
 * Un élément du fil :
 * - `personne` : un message envoyé ;
 * - `bot` : une réponse du bot, avec ses cartes (créneaux, réservations) et sa proposition ; `ecrit` passe à vrai quand le texte a fini de s'écrire ;
 * - `clic` : le résultat d'un clic, écrit par le code ;
 * - `refus` : une erreur ou un refus du back (message en cours, limite atteinte, service indisponible…), avec son texte.
 */
type Entree =
  | { readonly type: 'personne'; readonly texte: string }
  | { readonly type: 'bot'; readonly reponse: ChatReponse; readonly ecrit: WritableSignal<boolean> }
  | { readonly type: 'clic'; readonly resultat: ConfirmationReponse['resultat']; readonly texte: string }
  | { readonly type: 'refus'; readonly texte: string };

@Component({
  selector: 'app-chat',
  imports: [BoutonsConfirmation, CarteCreneau, CarteReservation, TexteProgressif],
  templateUrl: './chat.html',
  styleUrl: './chat.css',
})
export class Chat {
  private readonly api = inject(Api);
  private readonly session = inject(Session);

  protected readonly maxCaracteres = MESSAGE_MAX_CARACTERES;

  /** Le fil de la conversation, du plus ancien au plus récent. */
  protected readonly fil = signal<readonly Entree[]>([]);

  /** Le message en cours de saisie. */
  protected readonly brouillon = signal('');

  /** Vrai pendant que le bot répond : l'envoi est bloqué. La vraie garde est celle du back (réponse 409). */
  protected readonly attente = signal(false);

  /** La seule proposition encore cliquable : la dernière reçue, tant qu'elle n'a pas été traitée. */
  protected readonly actionCliquable = signal<string | null>(null);

  /** Vrai pendant l'envoi d'un clic : les boutons sont bloqués. Le back, lui, n'écrit qu'une fois même sur un double clic. */
  protected readonly clicEnCours = signal(false);

  /** Vrai pendant « Nouvelle conversation » : ni message ni clic ne part avant la réponse du back. */
  protected readonly remiseAZero = signal(false);

  /** Le statut des créneaux n'est montré qu'au responsable (SPEC.md, « Sorties »). */
  protected readonly estResponsable = computed(() => this.session.personne()?.profil === 'responsable');

  protected readonly peutEnvoyer = computed(() => !this.attente() && !this.remiseAZero() && this.brouillon().trim() !== '');

  /** Les bulles du fil, pour faire défiler la page jusqu'à la dernière. */
  private readonly bulles = viewChildren<ElementRef<HTMLElement>>('bulle');

  constructor() {
    // À chaque nouvelle bulle, la page défile jusqu'à son début : on lit une longue réponse depuis sa première ligne.
    afterRenderEffect(() => {
      const moinsDAnimations = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.bulles()
        .at(-1)
        ?.nativeElement.scrollIntoView({ block: 'start', behavior: moinsDAnimations ? 'auto' : 'smooth' });
    });
    void this.commencer();
  }

  /** Envoie le message saisi et affiche la réponse du bot, ou le refus du back. */
  protected async envoyer(evenement: Event): Promise<void> {
    // Sans cette ligne, le navigateur rechargerait la page.
    evenement.preventDefault();
    const message = this.brouillon().trim();
    if (message === '' || this.attente() || this.remiseAZero()) {
      return;
    }
    this.ajouter({ type: 'personne', texte: message });
    this.brouillon.set('');
    this.attente.set(true);
    try {
      const reponse = await this.api.envoyerMessage(message);
      this.ajouter({ type: 'bot', reponse, ecrit: signal(false) });
      // Une nouvelle proposition remplace la précédente, comme dans le back.
      if (reponse.actionEnAttente !== null) {
        this.actionCliquable.set(reponse.actionEnAttente.id);
      }
    } catch (echec) {
      await this.signalerEchec(echec);
    } finally {
      this.attente.set(false);
    }
  }

  /**
   * Entrée envoie le message. Maj+Entrée va à la ligne : Angular n'appelle `(keydown.enter)` que pour Entrée seule,
   * sans touche Maj, Ctrl ou Alt.
   */
  protected toucheEntree(evenement: Event, formulaire: HTMLFormElement): void {
    // Pendant la saisie d'un caractère composé (accents sur certains claviers), Entrée ne doit pas envoyer.
    if ((evenement as KeyboardEvent).isComposing) {
      return;
    }
    evenement.preventDefault();
    formulaire.requestSubmit();
  }

  /**
   * Envoie le clic au back. Après une réponse, la proposition est close, quel que soit le résultat.
   * Si le serveur d'outils n'a pas répondu (503), l'action est restée en attente : les boutons restent, un nouveau clic la retente.
   */
  protected async cliquer(actionId: string, decision: ConfirmationDemande['decision']): Promise<void> {
    if (this.clicEnCours() || this.remiseAZero()) {
      return;
    }
    this.clicEnCours.set(true);
    try {
      const reponse = await this.api.cliquer({ actionId, decision });
      this.actionCliquable.set(null);
      this.ajouter({ type: 'clic', resultat: reponse.resultat, texte: reponse.texte });
    } catch (echec) {
      if (echec instanceof ErreurApi && echec.statut === 404) {
        this.actionCliquable.set(null);
      }
      await this.signalerEchec(echec);
    } finally {
      this.clicEnCours.set(false);
    }
  }

  /**
   * « Nouvelle conversation » : le bot oublie tout, le fil se vide, l'ancienne proposition devient caduque.
   * Le bouton attend la fin d'un message ou d'un clic : sinon leur réponse arriverait dans le nouveau fil.
   */
  protected async recommencer(): Promise<void> {
    if (this.attente() || this.clicEnCours() || this.remiseAZero()) {
      return;
    }
    this.remiseAZero.set(true);
    try {
      await this.api.nouvelleConversation();
      this.fil.set([]);
      this.actionCliquable.set(null);
    } catch (echec) {
      await this.signalerEchec(echec);
    } finally {
      this.remiseAZero.set(false);
    }
  }

  /**
   * À l'ouverture de la page : nouvelle conversation côté back. Si elle échoue, le refus s'affiche ;
   * la conversation précédente continue alors côté back (cas rare, signalé dans le README).
   */
  private async commencer(): Promise<void> {
    try {
      await this.api.nouvelleConversation();
    } catch (echec) {
      await this.signalerEchec(echec);
    }
  }

  /** Une session finie (401) ramène à la connexion ; tout autre échec s'affiche dans le fil, avec le texte du back. */
  private async signalerEchec(echec: unknown): Promise<void> {
    if (echec instanceof ErreurApi && echec.statut === 401) {
      await this.session.terminer();
      return;
    }
    this.ajouter({ type: 'refus', texte: echec instanceof ErreurApi ? echec.message : TEXTE_SERVICE_INJOIGNABLE });
  }

  private ajouter(entree: Entree): void {
    this.fil.update((fil) => [...fil, entree]);
  }
}
