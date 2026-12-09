/**
 * Point d'entrée du front : démarre l'application Angular avec sa configuration.
 * Fichier généré par Angular, seulement commenté.
 */
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
