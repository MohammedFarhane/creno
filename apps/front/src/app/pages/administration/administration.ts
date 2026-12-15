/**
 * Page d'administration (`/administration`), réservée au responsable, partie lecture (sous-étape 2.7a) : les créneaux
 * d'une semaine du lundi au dimanche, à partir de la semaine en cours, statut compris, et les inscrits d'un créneau.
 * SPEC.md, « Sur les pages » (décisions du 14 décembre 2026). La page est en lecture seule : le responsable écrit
 * les créneaux par le chat.
 */
import { Component, computed, inject, signal } from '@angular/core';
import { LIBELLES_NIVEAU, type CreneauAffiche, type Inscrit } from '@creno/shared';
import { CarteCreneau } from '../../components/carte-creneau/carte-creneau';
import { formaterJour } from '../../format';
import { ajouterJours, aujourdhui, lundiDeLaSemaine } from '../../jours';
import { Api, ErreurApi, TEXTE_SERVICE_INJOIGNABLE } from '../../services/api';
import { Session } from '../../services/session';

/** Les inscrits du créneau ouvert : en cours de lecture (`inscrits` vide), lus, ou en échec (`erreur`). */
interface InscritsOuverts {
  readonly creneauId: number;
  readonly inscrits: readonly Inscrit[] | null;
  readonly erreur: string;
}

@Component({
  selector: 'app-administration',
  imports: [CarteCreneau],
  templateUrl: './administration.html',
  styleUrl: './administration.css',
})
export class Administration {
  private readonly api = inject(Api);
  private readonly session = inject(Session);

  /**
   * Le lundi de la semaine en cours, calculé une fois à l'ouverture. Les jours déjà passés de cette semaine restent
   * vides : le serveur d'outils ne liste jamais une séance commencée.
   */
  private readonly lundiCourant = lundiDeLaSemaine(aujourdhui());

  /** La semaine affichée : 0 pour la semaine en cours, 1 pour la suivante… jamais moins de 0. */
  protected readonly semaine = signal(0);

  /** Premier jour (un lundi) et dernier jour (un dimanche) de la semaine affichée, au format AAAA-MM-JJ. */
  private readonly du = computed(() => ajouterJours(this.lundiCourant, 7 * this.semaine()));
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

  constructor() {
    void this.charger();
  }

  /**
   * Passe à la semaine suivante (+1) ou précédente (-1). Les boutons s'en chargent : ils sont désactivés pendant
   * la lecture, et « Semaine précédente » l'est sur la semaine en cours.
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
