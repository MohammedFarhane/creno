/**
 * Route de la page « Coûts » du responsable (SPEC.md, « Sur les pages », décisions du 15 décembre 2026) : ce que
 * les appels au modèle ont consommé, jour par jour, et le coût du jour face au plafond journalier.
 * Les chiffres viennent de la table `journal`, que le back lit avec son propre compte : aucun outil n'est appelé.
 */
import { ajouterJours, debutDuJourBruxelles, joursEntre, maintenant } from '@creno/server-kit';
import { coutsParametresSchema, FUSEAU_HORAIRE, type Consommation, type ConsommationDuJour, type CoutsReponse } from '@creno/shared';
import { Router } from 'express';
import { COUTS_PERIODE_MAX_JOURS, PLAFOND_JOUR_DOLLARS } from '../config/settings.js';
import * as requetes from '../db/requetes.js';
import { coutDuJourDesMembres } from '../guardrails/budget.js';
import { refuserDemandeInvalide, sessionDe, type Dependances } from './commun.js';
import { exigerResponsable, exigerSession } from './gardes.js';

/** Ce que consomme un jour sans aucun appel au modèle. */
const AUCUN_APPEL: Consommation = { appels: 0, tokensEntree: 0, tokensSortie: 0, coutDollars: 0 };

/**
 * Route de la page « Coûts » : `GET /administration/couts?du=AAAA-MM-JJ&au=AAAA-MM-JJ`, réponse `CoutsReponse`.
 *
 * Réponses : 200 ; 400 pour une période mal formée, à l'envers ou plus longue que `COUTS_PERIODE_MAX_JOURS` ;
 * 401 sans session ; 403 pour un membre ; 500 si la base ne répond pas (l'application journalise l'erreur).
 */
export function routesCouts(dependances: Dependances): Router {
  const routes = Router();

  routes.get('/administration/couts', exigerSession(dependances), exigerResponsable(dependances), async (requete, reponse) => {
    const session = sessionDe(reponse);

    // 1. La période demandée : deux jours au bon format, dans l'ordre, et pas plus de COUTS_PERIODE_MAX_JOURS.
    const parametres = coutsParametresSchema.safeParse(requete.query);
    if (!parametres.success) {
      await refuserDemandeInvalide(dependances, session, reponse, 'periode_mal_formee');
      return;
    }
    const { du, au } = parametres.data;
    const nombreDeJours = joursEntre(du, au) + 1; // du 9 au 15 : 7 jours, les deux bouts compris
    if (nombreDeJours < 1 || nombreDeJours > COUTS_PERIODE_MAX_JOURS) {
      await refuserDemandeInvalide(dependances, session, reponse, 'periode_hors_limites');
      return;
    }

    // 2. Les appels au modèle de la période, additionnés jour par jour par la base.
    //    La période va de minuit le premier jour à minuit le lendemain du dernier, heure de Bruxelles.
    const debut = debutDuJourBruxelles(du);
    const fin = debutDuJourBruxelles(ajouterJours(au, 1));
    const lignes = await requetes.consommationParJour(dependances.db, debut, fin, FUSEAU_HORAIRE);

    // 3. Un élément par jour de la période. Un jour absent des lignes n'a eu aucun appel : il vaut zéro.
    const jours: ConsommationDuJour[] = [];
    for (let rang = 0; rang < nombreDeJours; rang++) {
      const jour = ajouterJours(du, rang);
      const ligne = lignes.find((lue) => lue.jour === jour);
      jours.push(ligne === undefined ? { jour, ...AUCUN_APPEL } : { ...ligne });
    }

    // 4. Le total de la période.
    const total: Consommation = { ...AUCUN_APPEL };
    for (const jour of jours) {
      total.appels += jour.appels;
      total.tokensEntree += jour.tokensEntree;
      total.tokensSortie += jour.tokensSortie;
      total.coutDollars += jour.coutDollars;
    }
    // Additionner des nombres à virgule laisse des restes (0,1 + 0,2 = 0,30000000000000004) :
    // le total est arrondi à six décimales, comme la colonne cout_dollars du journal.
    total.coutDollars = Math.round(total.coutDollars * 1_000_000) / 1_000_000;

    // 5. Le coût d'aujourd'hui face au plafond journalier : le même calcul que le plafond lui-même,
    //    donc les conversations des membres seulement.
    const coutMembresDollars = await coutDuJourDesMembres(dependances.db, maintenant());

    const corps: CoutsReponse = {
      jours,
      total,
      aujourdhui: { coutMembresDollars, plafondDollars: PLAFOND_JOUR_DOLLARS },
    };
    reponse.json(corps);
  });

  return routes;
}
