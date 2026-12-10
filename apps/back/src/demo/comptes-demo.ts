/**
 * Ajout des comptes de démonstration (SPEC.md, « Comptes ») avec le compte de base creno_back.
 * À la relance : un compte absent est ajouté ; un compte présent reçoit le mot de passe actuel
 * et son blocage est levé. Rien n'est supprimé.
 */
import { COMPTES_DEMO } from '@creno/server-kit';
import type pg from 'pg';
import { hacherMotDePasse } from '../auth/mot-de-passe.js';
import { dansUneTransaction } from '../db/pool.js';
import * as requetes from '../db/requetes.js';

/** Ce que le script a fait, compte par compte (adresses e-mail). Ne contient jamais le mot de passe. */
export interface RapportComptes {
  readonly ajoutes: string[];
  readonly remisANeuf: string[];
}

/**
 * Ajoute ou remet à neuf les six comptes de démonstration, tous avec le même mot de passe.
 * Les empreintes sont calculées avant la transaction : le calcul d'argon2 est lent exprès,
 * et la transaction reste ainsi courte. Tout est écrit, ou rien.
 *
 * @param motDePasse valeur de DEMO_PASSWORD, déjà vérifiée (12 caractères au moins).
 */
export async function ajouterComptesDemo(db: pg.Pool, motDePasse: string): Promise<RapportComptes> {
  const empreintes = await Promise.all(COMPTES_DEMO.map(() => hacherMotDePasse(motDePasse)));

  return dansUneTransaction(db, async (client) => {
    const rapport: RapportComptes = { ajoutes: [], remisANeuf: [] };
    for (const [index, compte] of COMPTES_DEMO.entries()) {
      const motDePasseHache = empreintes[index] as string;
      const id = await requetes.idMembreParEmail(client, compte.email);
      if (id === undefined) {
        await requetes.ajouterMembre(client, { ...compte, motDePasseHache });
        rapport.ajoutes.push(compte.email);
      } else {
        await requetes.remettreMotDePasse(client, id, motDePasseHache);
        rapport.remisANeuf.push(compte.email);
      }
    }
    return rapport;
  });
}
