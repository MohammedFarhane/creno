/**
 * Routes du front : la page de connexion, ouverte à tous, et le chat, réservé aux personnes connectées.
 * L'accueil (`/`) mène au chat tant que sa page n'est pas définie (SPEC.md, « Questions ouvertes »).
 * Toute autre adresse mène aussi au chat, donc à la connexion si personne n'est connecté.
 * Page du membre et administration arrivent aux étapes suivantes (SPEC.md, « Étapes et calendrier indicatif »).
 */
import { Routes } from '@angular/router';
import { Chat } from './pages/chat/chat';
import { Connexion } from './pages/connexion/connexion';
import { exigerConnexion } from './services/session';

export const routes: Routes = [
  { path: 'connexion', component: Connexion, title: 'Connexion · Créno' },
  { path: 'chat', component: Chat, canActivate: [exigerConnexion], title: 'Chat · Créno' },
  { path: '', pathMatch: 'full', redirectTo: 'chat' },
  { path: '**', redirectTo: 'chat' },
];
