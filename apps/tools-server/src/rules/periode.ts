/**
 * Règle : période de recherche de `lister_creneaux` (SPEC.md, « Outils et périmètre de chaque outil »).
 * Sans période : 7 jours à partir de maintenant. Au plus 31 jours par demande. Réglages dans settings.ts.
 */
import { ajouterJours, debutDuJourBruxelles, jourBruxelles, joursEntre } from '@creno/server-kit';
import { MS_PAR_JOUR } from './delais.js';


/** Durées lues dans les réglages (`PERIODE_LISTER_CRENEAUX`). */
export interface ReglagePeriode {
  readonly parDefautJours: number;
  readonly maxJours: number;
}

/** Période retenue, ou explication du refus (écrite par le code, transmise au modèle). */
export type ResultatPeriode =
  | { readonly ok: true; readonly debut: Date; readonly fin: Date }
  | { readonly ok: false; readonly explication: string };

/**
 * Calcule la période cherchée, en instants : du début (compris) à la fin (non comprise).
 *
 * - sans date : de maintenant à 7 jours plus tard ;
 * - avec `du` seulement : de minuit ce jour-là, pendant 7 jours ;
 * - avec `au` : jusqu'au lendemain minuit, pour que le jour `au` soit compris.
 * Les jours sont ceux de Bruxelles. Le nombre de jours est compté sur le calendrier, d'où les chaînes.
 *
 * @param demande dates données par le modèle, déjà vérifiées par Zod (format AAAA-MM-JJ, jour existant).
 * @param maintenant instant présent, lu une fois dans l'horloge par l'outil.
 */
export function periodeDeRecherche(
  demande: { readonly du?: string | undefined; readonly au?: string | undefined },
  maintenant: Date,
  reglage: ReglagePeriode,
): ResultatPeriode {
  const debut = demande.du === undefined ? maintenant : debutDuJourBruxelles(demande.du);

  if (demande.au === undefined) {
    const fin =
      demande.du === undefined
        ? new Date(maintenant.getTime() + reglage.parDefautJours * MS_PAR_JOUR)
        : debutDuJourBruxelles(ajouterJours(demande.du, reglage.parDefautJours));
    return { ok: true, debut, fin };
  }

  const premierJour = demande.du ?? jourBruxelles(maintenant);
  const nombreDeJours = joursEntre(premierJour, demande.au) + 1;
  if (nombreDeJours < 1) {
    // Sans « du », la période commence aujourd'hui : le refus ne parle pas d'une date que le modèle n'a pas donnée.
    const explication =
      demande.du === undefined
        ? 'La date de fin (au) est déjà passée.'
        : 'La date de fin (au) est avant la date de début (du).';
    return { ok: false, explication };
  }
  if (nombreDeJours > reglage.maxJours) {
    return {
      ok: false,
      explication: `La période demandée couvre ${nombreDeJours} jours : ${reglage.maxJours} au plus par demande.`,
    };
  }
  return { ok: true, debut, fin: debutDuJourBruxelles(ajouterJours(demande.au, 1)) };
}
