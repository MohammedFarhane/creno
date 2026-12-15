/**
 * Vérification d'une connexion par e-mail et mot de passe (SPEC.md, « Garde-fous retenus », Connexion).
 * 5 échecs de suite bloquent le compte 15 minutes ; à la fin du blocage, 5 nouveaux essais.
 * Même réponse pour une adresse inconnue et un mauvais mot de passe.
 */
import type { ConnexionDemande } from '@creno/shared';
import type pg from 'pg';
import { DUREE_BLOCAGE_MINUTES, ECHECS_AVANT_BLOCAGE } from '../config/settings.js';
import * as requetes from '../db/requetes.js';
import { hacherMotDePasse, verifierMotDePasse } from './mot-de-passe.js';

/** Issue d'une tentative de connexion. Le membre est connu si l'adresse correspond à un compte. */
export type ResultatConnexion =
  | { readonly ok: true; readonly membreId: number }
  | { readonly ok: false; readonly raison: 'identifiants' | 'bloque'; readonly membreId: number | null };

let empreinteFactice: Promise<string> | undefined;

/**
 * Empreinte d'un mot de passe que personne ne connaît. Pour une adresse inconnue, on la vérifie quand même :
 * la réponse prend alors le même temps que pour un vrai compte, et la durée ne trahit pas quelles adresses existent.
 */
function empreintePourAdresseInconnue(): Promise<string> {
  empreinteFactice ??= hacherMotDePasse('adresse-inconnue-aucun-mot-de-passe');
  return empreinteFactice;
}

/**
 * Vérifie l'e-mail et le mot de passe, et tient le compteur d'échecs.
 * Un compte sans mot de passe est refusé comme une adresse inconnue. La base le permet pour l'activation des
 * comptes (étape 5), qui n'a pas été construite : les comptes de démonstration ont tous un mot de passe.
 * Pendant un blocage, le mot de passe n'est même pas vérifié.
 */
export async function verifierConnexion(db: pg.Pool, demande: ConnexionDemande, instant: Date): Promise<ResultatConnexion> {
  const membre = await requetes.lireMembrePourConnexion(db, demande.email);
  if (membre === undefined || membre.motDePasseHache === null) {
    await verifierMotDePasse(await empreintePourAdresseInconnue(), demande.motDePasse);
    return { ok: false, raison: 'identifiants', membreId: membre?.id ?? null };
  }

  if (membre.bloqueJusquA !== null) {
    if (membre.bloqueJusquA > instant) {
      return { ok: false, raison: 'bloque', membreId: membre.id };
    }
    await requetes.leverBlocageTermine(db, membre.id, instant);
  }

  if (await verifierMotDePasse(membre.motDePasseHache, demande.motDePasse)) {
    await requetes.remettreAZeroEchecs(db, membre.id);
    return { ok: true, membreId: membre.id };
  }

  const finBlocage = new Date(instant.getTime() + DUREE_BLOCAGE_MINUTES * 60 * 1000);
  const bloque = await requetes.compterEchec(db, membre.id, ECHECS_AVANT_BLOCAGE, finBlocage);
  return { ok: false, raison: bloque ? 'bloque' : 'identifiants', membreId: membre.id };
}
