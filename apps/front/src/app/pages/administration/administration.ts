/**
 * Page d'administration (`/administration`), réservée au responsable : les créneaux d'une semaine, à partir
 * d'aujourd'hui, statut compris ; les inscrits d'un créneau sur demande ; ajouter, modifier et annuler un créneau,
 * avec le même bouton « Confirmer » que le chat. SPEC.md, « Sur les pages » (décisions du 14 décembre 2026).
 * Le formulaire, la proposition et le texte du clic s'affichent à un seul endroit, en haut de la page.
 */
import { afterNextRender, Component, computed, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import {
  ajouterCreneauParametresSchema,
  LIBELLES_NIVEAU,
  modifierCreneauParametresSchema,
  type ActionEnAttente,
  type ConfirmationDemande,
  type ConfirmationReponse,
  type CreneauAffiche,
  type Inscrit,
  type LieuAffiche,
} from '@creno/shared';
import { BoutonsConfirmation } from '../../components/boutons-confirmation/boutons-confirmation';
import { CarteCreneau } from '../../components/carte-creneau/carte-creneau';
import { FormulaireCreneau, type ChampsSaisis } from '../../components/formulaire-creneau/formulaire-creneau';
import { formaterJour } from '../../format';
import { ajouterJours, aujourdhui } from '../../jours';
import { Api, ErreurApi, TEXTE_SERVICE_INJOIGNABLE } from '../../services/api';
import { Session } from '../../services/session';

/** Les inscrits du créneau ouvert : en cours de lecture (`inscrits` vide), lus, ou en échec (`erreur`). */
interface InscritsOuverts {
  readonly creneauId: number;
  readonly inscrits: readonly Inscrit[] | null;
  readonly erreur: string;
}

/**
 * Ce que montre la zone d'action, en haut de la page : le formulaire (d'ajout si `creneau` est `null`, sinon de
 * modification), la proposition à confirmer, ou la réponse du back au clic. Une seule chose à la fois.
 */
type ZoneAction =
  | { readonly type: 'formulaire'; readonly creneau: CreneauAffiche | null }
  | { readonly type: 'proposition'; readonly action: ActionEnAttente }
  | { readonly type: 'resultat'; readonly reponse: ConfirmationReponse };

/** Message quand le formulaire ne suit pas le schéma partagé (par exemple un nombre de places à virgule). */
export const TEXTE_CHAMPS_INVALIDES = 'Vérifie les champs du formulaire.';

@Component({
  selector: 'app-administration',
  imports: [BoutonsConfirmation, CarteCreneau, FormulaireCreneau],
  templateUrl: './administration.html',
  styleUrl: './administration.css',
})
export class Administration {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly injecteur = inject(Injector);

  /** Le premier jour montré par la page : aujourd'hui, lu une fois à l'ouverture. */
  private readonly premierJour = aujourdhui();

  /** La semaine affichée : 0 pour celle qui commence aujourd'hui, 1 pour la suivante… jamais moins de 0. */
  protected readonly semaine = signal(0);

  /** Premier et dernier jour de la semaine affichée, compris, au format AAAA-MM-JJ. */
  private readonly du = computed(() => ajouterJours(this.premierJour, 7 * this.semaine()));
  private readonly au = computed(() => ajouterJours(this.du(), 6));

  /** « Du lundi 14 décembre au dimanche 20 décembre ». */
  protected readonly periode = computed(() => `Du ${formaterJour(this.du())} au ${formaterJour(this.au())}`);

  /** Les créneaux de la semaine, ou `null` pendant la lecture. */
  protected readonly creneaux = signal<readonly CreneauAffiche[] | null>(null);

  /** Message écrit par le back quand la lecture des créneaux échoue, ou chaîne vide. */
  protected readonly erreur = signal('');

  /** Vrai pendant la lecture des créneaux : les boutons de semaine attendent, pour qu'une réponse lente n'en écrase pas une autre. */
  protected readonly chargement = computed(() => this.creneaux() === null && this.erreur() === '');

  /** Les inscrits du seul créneau ouvert, ou `null` si aucun ne l'est. */
  protected readonly ouverts = signal<InscritsOuverts | null>(null);

  protected readonly libellesNiveau = LIBELLES_NIVEAU;

  /** La zone d'action, en haut de la page, ou `null` si elle est fermée. */
  protected readonly zone = signal<ZoneAction | null>(null);

  /** Les trois contenus possibles de la zone, lus séparément par le gabarit. */
  protected readonly formulaire = computed(() => {
    const zone = this.zone();
    return zone?.type === 'formulaire' ? zone : null;
  });
  protected readonly proposition = computed(() => {
    const zone = this.zone();
    return zone?.type === 'proposition' ? zone.action : null;
  });
  protected readonly resultat = computed(() => {
    const zone = this.zone();
    return zone?.type === 'resultat' ? zone.reponse : null;
  });

  /** Message écrit par le back quand une proposition ou un clic échoue, ou chaîne vide. */
  protected readonly erreurAction = signal('');

  /** Les lieux du formulaire, lus à sa première ouverture ; `null` avant. */
  protected readonly lieux = signal<readonly LieuAffiche[] | null>(null);

  /** Vrai pendant la vérification d'une proposition par le back. */
  protected readonly envoiEnCours = signal(false);

  /** Vrai pendant l'envoi d'un clic : un double clic n'envoie rien de plus. */
  protected readonly clicEnCours = signal(false);

  private readonly zoneAction = viewChild<ElementRef<HTMLElement>>('zoneAction');

  constructor() {
    void this.charger();
  }

  /** Ouvre le formulaire d'ajout (`null`) ou de modification d'un créneau, et lit les lieux la première fois. */
  protected async ouvrirFormulaire(creneau: CreneauAffiche | null): Promise<void> {
    this.zone.set({ type: 'formulaire', creneau });
    this.erreurAction.set('');
    this.montrerZone();
    if (this.lieux() !== null) {
      return;
    }
    try {
      this.lieux.set((await this.api.lieux()).lieux);
    } catch (echec) {
      this.erreurAction.set(await this.messageDEchec(echec));
    }
  }

  /** Ferme la zone d'action. Une proposition en attente le reste côté back, jusqu'à son délai ou la suivante. */
  protected fermerZone(): void {
    this.zone.set(null);
    this.erreurAction.set('');
  }

  /**
   * Champs du formulaire envoyés : vérifiés avec le schéma partagé de l'outil, puis proposés au back.
   * Ajout : tous les champs. Modification : le créneau, puis seulement les champs remplis.
   */
  protected async proposerFormulaire(champs: ChampsSaisis): Promise<void> {
    const ouvert = this.formulaire();
    if (ouvert === null) {
      return;
    }
    if (ouvert.creneau === null) {
      const ajout = ajouterCreneauParametresSchema.safeParse(champs);
      if (!ajout.success) {
        this.erreurAction.set(TEXTE_CHAMPS_INVALIDES);
        return;
      }
      await this.proposer(() => this.api.proposerAjout(ajout.data));
    } else {
      const modification = modifierCreneauParametresSchema.safeParse({ creneauId: ouvert.creneau.id, ...champs });
      if (!modification.success) {
        this.erreurAction.set(TEXTE_CHAMPS_INVALIDES);
        return;
      }
      await this.proposer(() => this.api.proposerModification(modification.data));
    }
  }

  /** « Annuler ce créneau » : le back fait vérifier l'annulation à blanc, puis la page montre la proposition. */
  protected async annulerCreneau(creneauId: number): Promise<void> {
    this.zone.set(null);
    await this.proposer(() => this.api.proposerAnnulation({ creneauId }));
  }

  /**
   * Envoie le clic au back, par la même route que le chat. Après une réponse, la proposition est close et son texte
   * s'affiche ; une écriture faite relit la semaine. Si le back n'a pas répondu (503), la proposition reste :
   * un nouveau clic la retente. Une action inconnue (404) ferme la proposition.
   */
  protected async cliquer(actionId: string, decision: ConfirmationDemande['decision']): Promise<void> {
    if (this.clicEnCours()) {
      return;
    }
    this.clicEnCours.set(true);
    this.erreurAction.set('');
    try {
      const reponse = await this.api.cliquer({ actionId, decision });
      this.zone.set({ type: 'resultat', reponse });
      if (reponse.resultat === 'effectue') {
        this.ouverts.set(null);
        await this.charger();
      }
    } catch (echec) {
      if (echec instanceof ErreurApi && echec.statut === 404) {
        this.zone.set(null);
      }
      this.erreurAction.set(await this.messageDEchec(echec));
    } finally {
      this.clicEnCours.set(false);
    }
  }

  /**
   * Passe à la semaine suivante (+1) ou précédente (-1). Les boutons s'en chargent : ils sont désactivés pendant
   * la lecture, et « Semaine précédente » l'est sur la semaine d'aujourd'hui.
   */
  protected async changerSemaine(sens: 1 | -1): Promise<void> {
    this.semaine.update((semaine) => semaine + sens);
    this.ouverts.set(null);
    await this.charger();
  }

  /** Ouvre la liste des inscrits d'un créneau, ou la referme si elle était ouverte. Un seul créneau ouvert à la fois. */
  protected async basculerInscrits(creneauId: number): Promise<void> {
    if (this.ouverts()?.creneauId === creneauId) {
      this.ouverts.set(null);
      return;
    }
    this.ouverts.set({ creneauId, inscrits: null, erreur: '' });
    try {
      const { inscrits } = await this.api.inscrits(creneauId);
      this.mettreAJourInscrits(creneauId, { creneauId, inscrits, erreur: '' });
    } catch (echec) {
      const message = await this.messageDEchec(echec);
      this.mettreAJourInscrits(creneauId, { creneauId, inscrits: null, erreur: message });
    }
  }

  /** Niveau d'un inscrit pour l'écran ; le responsable inscrit à sa propre séance n'en a pas. */
  protected niveau(inscrit: Inscrit): string {
    return inscrit.niveau === null ? 'Responsable' : this.libellesNiveau[inscrit.niveau];
  }

  /**
   * Demande une proposition au back. Acceptée : la zone la montre avec « Confirmer » et « Annuler ». Refusée : le texte
   * du back s'affiche, et le formulaire reste ouvert pour corriger.
   */
  private async proposer(appel: () => Promise<ActionEnAttente>): Promise<void> {
    if (this.envoiEnCours()) {
      return;
    }
    this.envoiEnCours.set(true);
    this.erreurAction.set('');
    try {
      this.zone.set({ type: 'proposition', action: await appel() });
    } catch (echec) {
      this.erreurAction.set(await this.messageDEchec(echec));
    } finally {
      this.envoiEnCours.set(false);
    }
    this.montrerZone();
  }

  /** Amène la personne à la zone d'action, en haut de la page : le focus y fait défiler la page, une fois affichée. */
  private montrerZone(): void {
    afterNextRender(() => this.zoneAction()?.nativeElement.focus(), { injector: this.injecteur });
  }

  /** Lit les créneaux de la semaine affichée. */
  private async charger(): Promise<void> {
    this.creneaux.set(null);
    this.erreur.set('');
    try {
      this.creneaux.set((await this.api.creneauxAdministration(this.du(), this.au())).creneaux);
    } catch (echec) {
      this.erreur.set(await this.messageDEchec(echec));
    }
  }

  /** Range la réponse, sauf si la personne a entre-temps fermé ce créneau ou en a ouvert un autre. */
  private mettreAJourInscrits(creneauId: number, valeur: InscritsOuverts): void {
    if (this.ouverts()?.creneauId === creneauId) {
      this.ouverts.set(valeur);
    }
  }

  /** Une session finie (401) ramène à la connexion ; tout autre échec donne le texte du back à afficher. */
  private async messageDEchec(echec: unknown): Promise<string> {
    if (echec instanceof ErreurApi && echec.statut === 401) {
      await this.session.terminer();
      return '';
    }
    return echec instanceof ErreurApi ? echec.message : TEXTE_SERVICE_INJOIGNABLE;
  }
}
