/**
 * Mémoire courte de la météo : une prévision est gardée 30 minutes par coordonnées.
 * Les deux espaces d'un même site partagent donc la même prévision, et Open-Meteo n'est pas
 * rappelé à chaque message (SPEC.md, « Gestion des erreurs et limites d'exécution »).
 */
import { maintenant } from '@creno/server-kit';
import { MS_PAR_MINUTE } from '../rules/delais.js';
import type { HeureMeteo } from '../rules/meteo.js';
import type { Coordonnees, ResultatPrevisions } from './open-meteo.js';

/** Ce que les outils utilisent pour obtenir une prévision. */
export interface SourceMeteo {
  previsions(coordonnees: Coordonnees): Promise<ResultatPrevisions>;
}

/**
 * Crée une source de météo avec mémoire.
 *
 * Seules les réussites sont gardées : après un échec, la demande suivante rappelle Open-Meteo.
 * La mémoire vit dans le processus : elle se vide au redémarrage du serveur d'outils.
 *
 * @param charger fonction qui appelle vraiment Open-Meteo (ou une météo simulée dans les tests).
 * @param dureeMinutes durée de conservation, lue dans les réglages (`MEMOIRE_METEO_MINUTES`).
 */
export function creerMemoireMeteo(
  charger: (coordonnees: Coordonnees) => Promise<ResultatPrevisions>,
  dureeMinutes: number,
): SourceMeteo {
  const memoire = new Map<string, { heures: HeureMeteo[]; chargeeA: number }>();
  return {
    async previsions(coordonnees) {
      const cle = `${coordonnees.latitude.toFixed(5)},${coordonnees.longitude.toFixed(5)}`;
      const instant = maintenant().getTime();
      const gardee = memoire.get(cle);
      if (gardee !== undefined && instant - gardee.chargeeA < dureeMinutes * MS_PAR_MINUTE) {
        return { ok: true, heures: gardee.heures };
      }
      const resultat = await charger(coordonnees);
      if (resultat.ok) {
        memoire.set(cle, { heures: resultat.heures, chargeeA: instant });
      }
      return resultat;
    },
  };
}
