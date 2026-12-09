/**
 * Composant racine du front. Provisoire : il sert seulement à l'essai du code partagé (sous-étape 1.3).
 * Il affiche des valeurs importées de @creno/shared et valide un message avec un schéma Zod partagé.
 * Les vraies pages (connexion, chat) arrivent à la sous-étape 1.9.
 */
import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import {
  LIBELLES_NIVEAU,
  MESSAGE_MAX_CARACTERES,
  NIVEAUX,
  chatDemandeSchema,
} from '@creno/shared';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  /** Libellés des niveaux, lus dans le paquet partagé. */
  protected readonly niveaux = NIVEAUX.map((niveau) => LIBELLES_NIVEAU[niveau]);

  /** Longueur maximale d'un message, lue dans le settings.ts partagé. */
  protected readonly maxCaracteres = MESSAGE_MAX_CARACTERES;

  /** Vrai si le schéma Zod partagé refuse bien, dans le navigateur, un message trop long. */
  protected readonly messageTropLongRefuse = !chatDemandeSchema.safeParse({
    message: 'a'.repeat(MESSAGE_MAX_CARACTERES + 1),
  }).success;
}
