/**
 * Tests des formats d'échange : ce qui doit passer passe, ce qui doit être refusé l'est.
 * Ils vérifient surtout les limites (longueur du message) et le refus des clés inattendues.
 */
import { describe, expect, it } from 'vitest';
import {
  ajouterCreneauParametresSchema,
  annulerReservationParametresSchema,
  chatDemandeSchema,
  confirmationDemandeSchema,
  connexionDemandeSchema,
  creneauAfficheSchema,
  coutsParametresSchema,
  erreurReponseSchema,
  inscritSchema,
  listeInscritsParametresSchema,
  membreListeSchema,
  mesReservationsParametresSchema,
  modifierCreneauParametresSchema,
  modifierReservationParametresSchema,
  sansParametreSchema,
} from './echanges.js';
import { MESSAGE_MAX_CARACTERES } from './settings.js';

describe('chatDemandeSchema', () => {
  it('accepte un message de la longueur maximale', () => {
    const message = 'a'.repeat(MESSAGE_MAX_CARACTERES);
    expect(chatDemandeSchema.safeParse({ message }).success).toBe(true);
  });

  it('refuse un message trop long d’un caractère', () => {
    const message = 'a'.repeat(MESSAGE_MAX_CARACTERES + 1);
    const resultat = chatDemandeSchema.safeParse({ message });
    expect(resultat.success).toBe(false);
    expect(resultat.error?.issues[0]?.message).toBe(
      `Le message dépasse ${MESSAGE_MAX_CARACTERES} caractères.`,
    );
  });

  it('refuse un message vide ou fait seulement d’espaces', () => {
    expect(chatDemandeSchema.safeParse({ message: '' }).success).toBe(false);
    expect(chatDemandeSchema.safeParse({ message: '   \n ' }).success).toBe(false);
  });

  it('retire les espaces autour du message', () => {
    expect(chatDemandeSchema.parse({ message: '  bonjour  ' }).message).toBe('bonjour');
  });

  it('refuse une identité ou une conversation fournie par le navigateur', () => {
    expect(chatDemandeSchema.safeParse({ message: 'salut', membreId: 2 }).success).toBe(false);
    expect(
      chatDemandeSchema.safeParse({ message: 'salut', conversationId: crypto.randomUUID() }).success,
    ).toBe(false);
  });
});

describe('erreurReponseSchema', () => {
  it('accepte une erreur du back et refuse une clé de plus', () => {
    expect(erreurReponseSchema.safeParse({ erreur: 'non_connecte', message: 'Connecte-toi.' }).success).toBe(true);
    expect(erreurReponseSchema.safeParse({ erreur: 'x', message: 'y', pile: 'Error: …' }).success).toBe(false);
  });
});

describe('connexionDemandeSchema', () => {
  it('accepte un e-mail et un mot de passe', () => {
    const demande = { email: 'lea@example.org', motDePasse: 'un mot de passe' };
    expect(connexionDemandeSchema.safeParse(demande).success).toBe(true);
  });

  it('refuse un e-mail invalide ou un mot de passe vide', () => {
    expect(connexionDemandeSchema.safeParse({ email: 'lea', motDePasse: 'x' }).success).toBe(false);
    expect(
      connexionDemandeSchema.safeParse({ email: 'lea@example.org', motDePasse: '' }).success,
    ).toBe(false);
  });
});

describe('confirmationDemandeSchema', () => {
  const actionId = crypto.randomUUID();

  it('accepte les deux décisions prévues', () => {
    expect(confirmationDemandeSchema.safeParse({ actionId, decision: 'confirmer' }).success).toBe(true);
    expect(confirmationDemandeSchema.safeParse({ actionId, decision: 'annuler' }).success).toBe(true);
  });

  it('refuse une autre décision, par exemple un « oui »', () => {
    expect(confirmationDemandeSchema.safeParse({ actionId, decision: 'oui' }).success).toBe(false);
  });

  it('refuse un identifiant d’action qui n’est pas un UUID', () => {
    expect(confirmationDemandeSchema.safeParse({ actionId: '42', decision: 'confirmer' }).success).toBe(
      false,
    );
  });
});

describe('creneauAfficheSchema', () => {
  const creneau = {
    id: 12,
    titre: 'Initiation en falaise',
    type: 'sortie',
    debut: '2026-12-19T09:00:00+01:00',
    fin: '2026-12-19T16:00:00+01:00',
    site: 'Les Grands Malades',
    espace: 'falaise',
    exterieur: true,
    niveauRequis: 'debutant',
    placesRestantes: 3,
    statut: 'ouvert',
    meteo: {
      verdict: 'mauvaise',
      critereEnCause: 'vent',
      previsions: {
        temperatureMinC: 6,
        temperatureMaxC: 9.5,
        pluieSeanceMm: 0,
        pluie24hAvantMm: 0.4,
        humiditeMaxPourcent: 78,
        ventMaxKmh: 42,
      },
    },
  };

  it('accepte un créneau complet', () => {
    expect(creneauAfficheSchema.safeParse(creneau).success).toBe(true);
  });

  it('accepte une séance en salle sans météo', () => {
    const enSalle = { ...creneau, espace: 'salle', exterieur: false, meteo: null };
    expect(creneauAfficheSchema.safeParse(enSalle).success).toBe(true);
  });

  it('refuse un niveau inconnu', () => {
    expect(creneauAfficheSchema.safeParse({ ...creneau, niveauRequis: 'expert' }).success).toBe(false);
  });

  it('refuse un nombre de places négatif', () => {
    expect(creneauAfficheSchema.safeParse({ ...creneau, placesRestantes: -1 }).success).toBe(false);
  });

  it('refuse une date sans décalage horaire', () => {
    expect(creneauAfficheSchema.safeParse({ ...creneau, debut: '2026-12-19T09:00:00' }).success).toBe(
      false,
    );
  });
});

describe('paramètres des réservations (mes_reservations, annuler_reservation)', () => {
  it('annuler : accepte une liste choisie ou « toutes »', () => {
    expect(annulerReservationParametresSchema.safeParse({ reservations: [3] }).success).toBe(true);
    expect(annulerReservationParametresSchema.safeParse({ reservations: [3, 7] }).success).toBe(true);
    expect(annulerReservationParametresSchema.safeParse({ reservations: 'toutes' }).success).toBe(true);
  });

  it('annuler : refuse une liste vide, un autre mot que « toutes » ou un identifiant invalide', () => {
    expect(annulerReservationParametresSchema.safeParse({ reservations: [] }).success).toBe(false);
    expect(annulerReservationParametresSchema.safeParse({ reservations: 'tout' }).success).toBe(false);
    expect(annulerReservationParametresSchema.safeParse({ reservations: [0] }).success).toBe(false);
    expect(annulerReservationParametresSchema.safeParse({}).success).toBe(false);
  });

  it('le membre visé passe le schéma : c’est le serveur d’outils qui le réserve au responsable', () => {
    expect(annulerReservationParametresSchema.safeParse({ reservations: 'toutes', membreViseId: 4 }).success).toBe(true);
    expect(mesReservationsParametresSchema.safeParse({ membreViseId: 4 }).success).toBe(true);
    expect(mesReservationsParametresSchema.safeParse({}).success).toBe(true);
  });

  it('refuse une identité glissée sous un autre nom', () => {
    expect(mesReservationsParametresSchema.safeParse({ membreId: 4 }).success).toBe(false);
    expect(annulerReservationParametresSchema.safeParse({ reservations: [3], membreId: 4 }).success).toBe(false);
  });
});

describe('paramètres de modifier_reservation', () => {
  it('demande la réservation à remplacer et le nouveau créneau', () => {
    expect(modifierReservationParametresSchema.safeParse({ reservationId: 3, creneauId: 8 }).success).toBe(true);
    expect(modifierReservationParametresSchema.safeParse({ reservationId: 3 }).success).toBe(false);
    expect(modifierReservationParametresSchema.safeParse({ creneauId: 8 }).success).toBe(false);
  });

  it('refuse un membre glissé dans les paramètres : le responsable ne modifie que pour lui-même', () => {
    expect(modifierReservationParametresSchema.safeParse({ reservationId: 3, creneauId: 8, membreViseId: 4 }).success).toBe(false);
    expect(modifierReservationParametresSchema.safeParse({ reservationId: 3, creneauId: 8, membreId: 4 }).success).toBe(false);
  });
});

describe('lectures du responsable', () => {
  it('un membre listé n’a jamais d’e-mail : une clé de plus fait refuser le résultat', () => {
    expect(membreListeSchema.safeParse({ id: 3, nom: 'Léa Martin', niveau: 'intermediaire' }).success).toBe(true);
    expect(membreListeSchema.safeParse({ id: 3, nom: 'Léa Martin', niveau: 'intermediaire', email: 'lea@example.org' }).success).toBe(false);
    expect(inscritSchema.safeParse({ id: 3, nom: 'Léa Martin', niveau: null, email: 'lea@example.org' }).success).toBe(false);
  });

  it('sans paramètre : tout paramètre glissé est refusé', () => {
    expect(sansParametreSchema.safeParse({}).success).toBe(true);
    expect(sansParametreSchema.safeParse({ profil: 'responsable' }).success).toBe(false);
  });

  it('liste_inscrits : un créneau, et rien d’autre', () => {
    expect(listeInscritsParametresSchema.safeParse({ creneauId: 8 }).success).toBe(true);
    expect(listeInscritsParametresSchema.safeParse({ creneauId: 8, membreViseId: 3 }).success).toBe(false);
    expect(listeInscritsParametresSchema.safeParse({}).success).toBe(false);
  });
});

describe('écritures des créneaux', () => {
  const cours = {
    titre: 'Cours débutant',
    type: 'cours',
    lieuId: 1,
    jour: '2026-12-20',
    heureDebut: '18:00',
    heureFin: '20:00',
    niveauRequis: 'debutant',
    nombrePlaces: 8,
  };

  it('jour au format AAAA-MM-JJ et heures HH:MM : un instant avec décalage, calculé par le modèle, est refusé', () => {
    expect(ajouterCreneauParametresSchema.safeParse(cours).success).toBe(true);
    expect(ajouterCreneauParametresSchema.safeParse({ ...cours, heureDebut: '24:00' }).success).toBe(false);
    expect(ajouterCreneauParametresSchema.safeParse({ ...cours, heureDebut: '2026-12-20T18:00:00+01:00' }).success).toBe(false);
    expect(ajouterCreneauParametresSchema.safeParse({ ...cours, jour: '20/12/2026' }).success).toBe(false);
  });

  it('titre vide, places à zéro, champ en trop : refusés', () => {
    expect(ajouterCreneauParametresSchema.safeParse({ ...cours, titre: '   ' }).success).toBe(false);
    expect(ajouterCreneauParametresSchema.safeParse({ ...cours, nombrePlaces: 0 }).success).toBe(false);
    expect(ajouterCreneauParametresSchema.safeParse({ ...cours, statut: 'ouvert' }).success).toBe(false);
  });

  it('modifier_creneau : le créneau, puis seulement ce qui change ; jamais de statut', () => {
    expect(modifierCreneauParametresSchema.safeParse({ creneauId: 8, nombrePlaces: 10 }).success).toBe(true);
    expect(modifierCreneauParametresSchema.safeParse({ nombrePlaces: 10 }).success).toBe(false);
    expect(modifierCreneauParametresSchema.safeParse({ creneauId: 8, statut: 'annule' }).success).toBe(false);
  });
});

describe('page « Coûts »', () => {
  it('deux jours au format AAAA-MM-JJ, et rien d’autre', () => {
    expect(coutsParametresSchema.safeParse({ du: '2026-12-09', au: '2026-12-15' }).success).toBe(true);
    expect(coutsParametresSchema.safeParse({ du: '09/12/2026', au: '2026-12-15' }).success).toBe(false);
    expect(coutsParametresSchema.safeParse({ du: '2026-12-09' }).success).toBe(false);
    expect(coutsParametresSchema.safeParse({ du: '2026-12-09', au: '2026-12-15', membreId: 3 }).success).toBe(false);
  });
});
