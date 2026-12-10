/**
 * Liste des comptes de démonstration, partagée par les deux serveurs : le back les ajoute (compte creno_back),
 * le serveur d'outils y trouve les deux figurants qui remplissent la séance complète.
 * Comptes fictifs ; aucun mot de passe ici, il vient de DEMO_PASSWORD (.env). SPEC.md, « Comptes ».
 */
import type { Niveau, Profil } from '@creno/shared';

/** Un compte de démonstration. */
export interface CompteDemo {
  readonly nom: string;
  /** Adresse en `.example` : ce nom de domaine est réservé, il n'existe pas sur Internet. */
  readonly email: string;
  readonly profil: Profil;
  /** `null` pour la responsable : elle n'a pas de niveau et réserve tout créneau (SPEC.md, « Réserver »). */
  readonly niveau: Niveau | null;
  /** Vrai pour les deux figurants, qui remplissent la séance complète. */
  readonly figurant: boolean;
}

/** Les six comptes de démonstration : trois membres pour la démonstration, deux figurants, la responsable. */
export const COMPTES_DEMO: readonly CompteDemo[] = [
  { nom: 'Léa Martin', email: 'lea.martin@verticalsquad.example', profil: 'membre', niveau: 'intermediaire', figurant: false },
  { nom: 'Tom Dubois', email: 'tom.dubois@verticalsquad.example', profil: 'membre', niveau: 'debutant', figurant: false },
  { nom: 'Zoé Lambert', email: 'zoe.lambert@verticalsquad.example', profil: 'membre', niveau: 'professionnel', figurant: false },
  { nom: 'Marc Petit', email: 'marc.petit@verticalsquad.example', profil: 'membre', niveau: 'debutant', figurant: true },
  { nom: 'Sophie Renard', email: 'sophie.renard@verticalsquad.example', profil: 'membre', niveau: 'intermediaire', figurant: true },
  { nom: 'Claire Dumont', email: 'claire.dumont@verticalsquad.example', profil: 'responsable', niveau: null, figurant: false },
];
