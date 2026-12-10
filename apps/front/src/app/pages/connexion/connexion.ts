/**
 * Page de connexion par e-mail et mot de passe (SPEC.md, « Comptes et niveaux »).
 * Le navigateur vérifie les champs obligatoires et le format de l'e-mail ; le schéma partagé revérifie ;
 * le back décide. Son message d'erreur (identifiants refusés, compte bloqué) s'affiche tel quel.
 */
import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { connexionDemandeSchema } from '@creno/shared';
import { Api, ErreurApi, TEXTE_SERVICE_INJOIGNABLE } from '../../services/api';
import { Session } from '../../services/session';

@Component({
  selector: 'app-connexion',
  templateUrl: './connexion.html',
  styleUrl: './connexion.css',
})
export class Connexion {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly routeur = inject(Router);

  /** Vrai pendant l'appel au back : un second envoi est ignoré. */
  protected readonly enCours = signal(false);

  /** Message d'erreur affiché sous le formulaire, ou chaîne vide. */
  protected readonly erreur = signal('');

  /** Vrai si la personne a demandé à voir le mot de passe qu'elle tape. */
  protected readonly motDePasseVisible = signal(false);

  /**
   * Envoi du formulaire. Le navigateur ne déclenche cet envoi que si les champs sont valides
   * (attributs `required` et `type="email"`).
   */
  protected async seConnecter(evenement: SubmitEvent, formulaire: HTMLFormElement): Promise<void> {
    // Sans cette ligne, le navigateur rechargerait la page.
    evenement.preventDefault();
    if (this.enCours()) {
      return;
    }
    const champs = new FormData(formulaire);
    const demande = connexionDemandeSchema.safeParse({
      email: champs.get('email'),
      motDePasse: champs.get('motDePasse'),
    });
    if (!demande.success) {
      this.erreur.set(demande.error.issues[0]?.message ?? 'Vérifie l’e-mail et le mot de passe.');
      return;
    }

    this.enCours.set(true);
    this.erreur.set('');
    try {
      this.session.ouvrir(await this.api.connexion(demande.data));
      await this.routeur.navigateByUrl('/chat');
    } catch (echec) {
      this.erreur.set(echec instanceof ErreurApi ? echec.message : TEXTE_SERVICE_INJOIGNABLE);
    } finally {
      this.enCours.set(false);
    }
  }
}
