/**
 * Plan des créneaux de démonstration : la semaine type, répétée, et les deux séances ajoutées à chaque lancement
 * (SPEC.md, « Créneaux de démonstration »). Fonction pure : elle reçoit l'instant présent, ne lit ni la base
 * ni l'horloge, et donne toujours le même plan pour le même instant.
 */
import { ajouterJours, instantBruxelles, jourBruxelles, jourDeLaSemaine, joursEntre } from '@creno/server-kit';
import type { Espace, Niveau, TypeCreneau } from '@creno/shared';

/** Un créneau prévu par le plan, prêt à être ajouté. */
export interface CreneauDuPlan {
  readonly debut: Date;
  readonly fin: Date;
  readonly type: TypeCreneau;
  readonly titre: string;
  readonly site: string;
  readonly espace: Espace;
  readonly niveauRequis: Niveau;
  readonly nombrePlaces: number;
  /** Vrai pour l'atelier que les deux figurants remplissent : la séance complète. */
  readonly aRemplir: boolean;
}

/** Une séance modèle : ses heures de Bruxelles (« HH:MM »), sans date. */
interface Modele {
  readonly debut: string;
  readonly fin: string;
  readonly type: TypeCreneau;
  readonly titre: string;
  readonly site: string;
  readonly espace: Espace;
  readonly niveauRequis: Niveau;
  readonly nombrePlaces: number;
}

const DIMANCHE = 0;
const MARDI = 2;
const MERCREDI = 3;
const JEUDI = 4;
const SAMEDI = 6;

/** Semaine type, hors samedi : une séance par jour de la semaine concerné. */
const SEMAINE_TYPE: Readonly<Record<number, Modele>> = {
  [MARDI]: {
    debut: '18:00', fin: '20:00', type: 'cours', titre: 'Cours d’initiation',
    site: 'Liège', espace: 'salle', niveauRequis: 'debutant', nombrePlaces: 10,
  },
  [MERCREDI]: {
    debut: '18:00', fin: '20:00', type: 'cours', titre: 'Cours sur le mur extérieur',
    site: 'Namur', espace: 'mur_exterieur', niveauRequis: 'intermediaire', nombrePlaces: 8,
  },
  [JEUDI]: {
    debut: '18:30', fin: '21:00', type: 'libre', titre: 'Grimpe libre du jeudi',
    site: 'Namur', espace: 'salle', niveauRequis: 'debutant', nombrePlaces: 20,
  },
  [DIMANCHE]: {
    debut: '10:00', fin: '12:00', type: 'cours', titre: 'Cours de perfectionnement',
    site: 'Liège', espace: 'salle', niveauRequis: 'professionnel', nombrePlaces: 6,
  },
};

/** Sorties du samedi, à tour de rôle : une falaise différente chaque semaine. */
const SORTIES: readonly Modele[] = [
  {
    debut: '10:00', fin: '16:00', type: 'sortie', titre: 'Sortie aux Grands Malades',
    site: 'Les Grands Malades', espace: 'falaise', niveauRequis: 'intermediaire', nombrePlaces: 8,
  },
  {
    debut: '10:00', fin: '16:00', type: 'sortie', titre: 'Sortie aux Rochers de Beez',
    site: 'Rochers de Beez', espace: 'falaise', niveauRequis: 'debutant', nombrePlaces: 8,
  },
  {
    debut: '10:00', fin: '16:00', type: 'sortie', titre: 'Sortie aux Rochers de Freÿr',
    site: 'Rochers de Freÿr', espace: 'falaise', niveauRequis: 'professionnel', nombrePlaces: 8,
  },
];

/** Un samedi connu, point de départ du tour de rôle : la falaise d'un samedi ne dépend pas du jour du lancement. */
const SAMEDI_DE_REFERENCE = '2026-01-03';

/** La séance de dernière minute : ce soir à 18:00, ou, s'il est trop tard, demain à 17:00. */
const DERNIERE_MINUTE: Modele = {
  debut: '18:00', fin: '20:00', type: 'libre', titre: 'Séance de dernière minute',
  site: 'Liège', espace: 'mur_exterieur', niveauRequis: 'debutant', nombrePlaces: 12,
};
const DERNIERE_MINUTE_LENDEMAIN: Modele = { ...DERNIERE_MINUTE, debut: '17:00', fin: '19:00' };

/** L'atelier de deux places, rempli par les deux figurants : la séance complète. */
const ATELIER_COMPLET: Modele = {
  debut: '12:00', fin: '13:30', type: 'cours', titre: 'Atelier nœuds et assurage',
  site: 'Namur', espace: 'salle', niveauRequis: 'debutant', nombrePlaces: 2,
};

/** L'atelier a lieu deux jours après le lancement. */
const JOURS_AVANT_ATELIER = 2;

/** Place une séance modèle un jour donné. */
function prevoir(jour: string, modele: Modele, aRemplir = false): CreneauDuPlan {
  return {
    ...modele,
    debut: instantBruxelles(jour, modele.debut),
    fin: instantBruxelles(jour, modele.fin),
    aRemplir,
  };
}

/** La séance de la semaine type pour ce jour, ou `undefined` s'il n'y en a pas. */
function modeleDuJour(jour: string): Modele | undefined {
  if (jourDeLaSemaine(jour) === SAMEDI) {
    const semaine = Math.floor(joursEntre(SAMEDI_DE_REFERENCE, jour) / 7);
    return SORTIES[semaine % SORTIES.length];
  }
  return SEMAINE_TYPE[jourDeLaSemaine(jour)];
}

/**
 * Créneaux de démonstration à partir de l'instant présent, dans l'ordre chronologique.
 * Seules les séances qui n'ont pas encore commencé sont gardées.
 *
 * @param semaines nombre de semaines couvertes, à partir d'aujourd'hui (réglage SEMAINES_DE_DEMONSTRATION).
 */
export function planDeDemonstration(maintenant: Date, semaines: number): CreneauDuPlan[] {
  const aujourdhui = jourBruxelles(maintenant);
  const prevus: CreneauDuPlan[] = [];

  for (let decalage = 0; decalage < semaines * 7; decalage += 1) {
    const jour = ajouterJours(aujourdhui, decalage);
    const modele = modeleDuJour(jour);
    if (modele !== undefined) {
      prevus.push(prevoir(jour, modele));
    }
  }

  // Ce soir à 18:00 si ce n'est pas encore commencé ; sinon demain à 17:00, une heure plus tôt :
  // lancé à 18:00 pile, « demain à 18:00 » tomberait à 24 h exactement, et non à moins de 24 h.
  const ceSoir = prevoir(aujourdhui, DERNIERE_MINUTE);
  prevus.push(ceSoir.debut > maintenant ? ceSoir : prevoir(ajouterJours(aujourdhui, 1), DERNIERE_MINUTE_LENDEMAIN));
  prevus.push(prevoir(ajouterJours(aujourdhui, JOURS_AVANT_ATELIER), ATELIER_COMPLET, true));

  return prevus
    .filter((creneau) => creneau.debut > maintenant)
    .sort((a, b) => a.debut.getTime() - b.debut.getTime());
}
