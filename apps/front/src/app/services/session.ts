/**
 * Qui est connecté, pour tout le front, et la garde des pages réservées aux personnes connectées.
 * Le navigateur ne voit jamais le cookie de session (il est httpOnly) : il connaît seulement
 * le nom, le profil et le niveau que le back lui donne (SPEC.md, « Garde-fous retenus », Session).
 */
import { Injectable, inject, signal } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import type { SessionInfo } from '@creno/shared';
import { Api } from './api';

/** L'état de la connexion, partagé par toutes les pages. */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly routeur = inject(Router);
  private readonly personneConnectee = signal<SessionInfo | null>(null);

  /** La personne connectée, ou `null`. En lecture seule : seules les deux méthodes ci-dessous la changent. */
  readonly personne = this.personneConnectee.asReadonly();

  /** Retient la personne que le back vient de reconnaître. */
  ouvrir(info: SessionInfo): void {
    this.personneConnectee.set(info);
  }

  /**
   * Oublie la personne et renvoie vers la page de connexion :
   * après une déconnexion, ou quand le back répond 401 (session expirée).
   */
  async terminer(): Promise<void> {
    this.personneConnectee.set(null);
    await this.routeur.navigateByUrl('/connexion');
  }
}

/**
 * Garde des pages réservées aux personnes connectées.
 * Après un rechargement de la page, le front ne sait plus qui est connecté : il le demande au back,
 * qui lit le cookie. Si personne n'est connecté, ou si le back ne répond pas, direction la page de connexion.
 * Ce n'est pas une protection : le back vérifie la session à chaque appel. La garde évite seulement
 * d'afficher une page qui ne pourrait pas fonctionner.
 */
export const exigerConnexion: CanActivateFn = async () => {
  // inject() doit être appelé avant le premier await.
  const session = inject(Session);
  const api = inject(Api);
  const routeur = inject(Router);

  if (session.personne() !== null) {
    return true;
  }
  const info = await api.lireSession().catch(() => null);
  if (info === null) {
    return routeur.parseUrl('/connexion');
  }
  session.ouvrir(info);
  return true;
};
