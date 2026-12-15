/**
 * Météo de plusieurs séances à la fois : une seule demande par coordonnées, toutes en parallèle,
 * puis le verdict de chaque séance par la règle de src/rules/meteo.ts.
 */
import type { Espace, MeteoAffichee } from '@creno/shared';
import { HORIZON_PREVISION_JOURS, SEUILS_METEO } from '../config/settings.js';
import { estExterieur, estTropLointaine, jugerMeteo, type HeureMeteo } from '../rules/meteo.js';
import type { SourceMeteo } from './memoire.js';
import type { Coordonnees } from './open-meteo.js';

/** Ce qu'il faut savoir d'une séance pour juger sa météo. */
export interface SeancePourMeteo {
  readonly id: number;
  readonly debut: Date;
  readonly fin: Date;
  readonly espace: Espace;
  readonly latitude: number;
  readonly longitude: number;
}

/**
 * Rend la météo de chaque séance : null pour une séance en salle, un verdict sinon.
 *
 * Open-Meteo n'est appelé que pour les séances en extérieur assez proches pour une prévision.
 * Les demandes partent en parallèle : au pire, l'attente est celle d'un seul lieu, pas leur somme.
 * Une panne est signalée (pour le journal) et donne « météo inconnue ».
 *
 * @param signalerPanne appelé une fois par coordonnées en échec, avec la raison.
 */
export async function meteoDesSeances(
  seances: readonly SeancePourMeteo[],
  source: SourceMeteo,
  maintenant: Date,
  signalerPanne: (raison: string, coordonnees: Coordonnees) => Promise<void>,
): Promise<Map<number, MeteoAffichee | null>> {
  const aCharger = new Map<string, Coordonnees>();
  for (const seance of seances) {
    if (estExterieur(seance.espace) && !estTropLointaine(seance.debut, maintenant, HORIZON_PREVISION_JOURS)) {
      aCharger.set(cle(seance), { latitude: seance.latitude, longitude: seance.longitude });
    }
  }

  // Une demande par lieu, toutes en même temps : Promise.all attend la dernière. Un échec donne null.
  const previsions = new Map<string, HeureMeteo[] | null>();
  await Promise.all(
    [...aCharger].map(async ([cleLieu, coordonnees]) => {
      const resultat = await source.previsions(coordonnees);
      if (!resultat.ok) {
        await signalerPanne(resultat.raison, coordonnees);
      }
      previsions.set(cleLieu, resultat.ok ? resultat.heures : null);
    }),
  );

  const meteo = new Map<number, MeteoAffichee | null>();
  for (const seance of seances) {
    meteo.set(
      seance.id,
      estExterieur(seance.espace)
        ? jugerMeteo(seance, previsions.get(cle(seance)) ?? null, maintenant, SEUILS_METEO, HORIZON_PREVISION_JOURS)
        : null,
    );
  }
  return meteo;
}

function cle(seance: SeancePourMeteo): string {
  return `${seance.latitude},${seance.longitude}`;
}
