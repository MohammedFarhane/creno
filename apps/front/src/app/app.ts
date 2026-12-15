/**
 * Composant racine : l'en-tête commun à toutes les pages, puis la page du moment.
 * Le nom « Créno », en haut à gauche, mène à l'accueil. Une fois la personne connectée, l'en-tête affiche le lien
 * fixe « Mes réservations » (SPEC.md, « Dans le chat »), les liens « Administration » et « Coûts » pour le responsable seulement,
 * son prénom et son nom, avec le bouton « Se déconnecter ».
 */
import { Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Api, ErreurApi, TEXTE_SERVICE_INJOIGNABLE } from './services/api';
import { Session } from './services/session';

@Component({
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  private readonly api = inject(Api);
  protected readonly session = inject(Session);

  /** Message affiché si la déconnexion échoue, ou chaîne vide. */
  protected readonly erreurDeconnexion = signal('');

  /**
   * Ferme la session côté back, puis oublie la personne côté front.
   * Si le back ne répond pas, la personne reste connectée et le voit : sur un poste partagé,
   * croire être déconnecté alors que la session reste ouverte serait trompeur.
   * Une session déjà expirée (401) compte comme une déconnexion réussie.
   */
  protected async seDeconnecter(): Promise<void> {
    this.erreurDeconnexion.set('');
    try {
      await this.api.deconnexion();
    } catch (echec) {
      if (!(echec instanceof ErreurApi && echec.statut === 401)) {
        this.erreurDeconnexion.set(
          `La déconnexion a échoué. ${echec instanceof ErreurApi ? echec.message : TEXTE_SERVICE_INJOIGNABLE}`,
        );
        return;
      }
    }
    await this.session.terminer();
  }
}
