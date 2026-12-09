/**
 * Configuration de l'application Angular : écoute des erreurs du navigateur et routes.
 * Les services d'appel à l'API s'y ajouteront à la sous-étape 1.9.
 */
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes)
  ]
};
