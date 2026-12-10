/**
 * Configuration de l'application Angular : écoute des erreurs du navigateur, routes et client HTTP.
 * Le client HTTP utilise l'API fetch du navigateur, choix par défaut d'Angular 22.
 */
import { provideHttpClient } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners(), provideRouter(routes), provideHttpClient()],
};
