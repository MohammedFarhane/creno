/**
 * Qui est connecté, pour tout le front, et les gardes des pages réservées : aux personnes connectées, ou au
 * responsable seul.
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
 * Qui est connecté, pour une garde. Après un rechargement de la page, le front ne sait plus qui est connecté :
 * il le demande au back, qui lit le cookie, puis le retient. `null` si personne n'est connecté, ou si le back
 * ne répond pas.
 */
async function trouverPersonneConnectee(session: Session, api: Api): Promise<SessionInfo | null> {
  const connue = session.personne();
  if (connue !== null) {
    return connue;
  }
  const info = await api.lireSession().catch(() => null);
  if (info !== null) {
    session.ouvrir(info);
  }
  return info;
}

/**
 * Garde des pages réservées aux personnes connectées. Sans personne connectée : direction la page de connexion.
 * Ce n'est pas une protection : le back vérifie la session à chaque appel. La garde évite seulement
 * d'afficher une page qui ne pourrait pas fonctionner.
 */
export const exigerConnexion: CanActivateFn = async () => {
  // inject() doit être appelé avant le premier await.
  const session = inject(Session);
  const api = inject(Api);
  const routeur = inject(Router);

  if ((await trouverPersonneConnectee(session, api)) === null) {
    return routeur.parseUrl('/connexion');
  }
  return true;
};

/**
 * Garde des pages d'administration et « Coûts », réservées au responsable (SPEC.md, « Sur les pages »). Sans personne
 * connectée : la page de connexion ; un membre : le chat. Ici non plus, ce n'est pas une protection : le back
 * refuse chaque appel d'un membre (403).
 */
export const exigerResponsable: CanActivateFn = async () => {
  const session = inject(Session);
  const api = inject(Api);
  const routeur = inject(Router);

  const personne = await trouverPersonneConnectee(session, api);
  if (personne === null) {
    return routeur.parseUrl('/connexion');
  }
  if (personne.profil !== 'responsable') {
    return routeur.parseUrl('/chat');
  }
  return true;
};
