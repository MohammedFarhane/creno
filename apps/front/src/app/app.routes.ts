/**
 * Routes du front : la page de connexion, ouverte à tous ; le chat et la page « Mes réservations », réservés aux
 * personnes connectées ; les pages d'administration et des coûts, réservées au responsable.
 * L'accueil (`/`) mène au chat tant que sa page n'est pas définie (SPEC.md, « Questions ouvertes »).
 * Toute autre adresse mène aussi au chat, donc à la connexion si personne n'est connecté.
 */
import { Routes } from '@angular/router';
import { Chat } from './pages/chat/chat';
import { Administration } from './pages/administration/administration';
import { Connexion } from './pages/connexion/connexion';
import { Couts } from './pages/couts/couts';
import { MonEspace } from './pages/mon-espace/mon-espace';
import { exigerConnexion, exigerResponsable } from './services/session';

export const routes: Routes = [
  { path: 'connexion', component: Connexion, title: 'Connexion · Créno' },
  { path: 'chat', component: Chat, canActivate: [exigerConnexion], title: 'Chat · Créno' },
  { path: 'mon-espace', component: MonEspace, canActivate: [exigerConnexion], title: 'Mes réservations · Créno' },
  { path: 'administration', component: Administration, canActivate: [exigerResponsable], title: 'Administration · Créno' },
  { path: 'couts', component: Couts, canActivate: [exigerResponsable], title: 'Coûts · Créno' },
  { path: '', pathMatch: 'full', redirectTo: 'chat' },
  { path: '**', redirectTo: 'chat' },
];
