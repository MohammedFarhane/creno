/**
 * Page du chat. Provisoire à la sous-étape 1.9a : elle prouve seulement que la connexion mène ici.
 * Le fil de la conversation, les cartes et les boutons « Confirmer » et « Annuler » arrivent à la sous-étape 1.9b.
 */
import { Component, computed, inject } from '@angular/core';
import { Session } from '../../services/session';

@Component({
  selector: 'app-chat',
  template: `
    <h1>Chat</h1>
    <p>Bonjour {{ prenom() }}. Le chat arrive à la sous-étape 1.9b.</p>
  `,
})
export class Chat {
  private readonly session = inject(Session);

  /** Le prénom de la personne connectée : le premier mot de son nom. */
  protected readonly prenom = computed(() => this.session.personne()?.nom.split(' ')[0] ?? '');
}
