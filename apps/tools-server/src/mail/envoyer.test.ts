/**
 * Tests des e-mails envoyés après une écriture, reçus pour de vrai par le Mailpit de test.
 * Base de test, horloge figée, météo simulée, aucun appel au modèle.
 * SPEC.md, « Par e-mail » et « Architecture », point 5 (décisions du 14 décembre 2026).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { figerHorloge, retablirHorloge, type Poste } from '@creno/server-kit';
import {
  annulerReservationResultatSchema,
  modifierReservationResultatSchema,
  reserverResultatSchema,
  type AnnulerReservationParametres,
} from '@creno/shared';
import { courriersRecus } from '../../tests/boite-mail.js';
import {
  ajouterReservationDeTest,
  identite,
  lignesDuJournal,
  MAINTENANT_TEST,
  ouvrirDependances,
  posteEnPanne,
  preparerDonnees,
  reservationsActives,
  statutsDesReservations,
  type DonneesDeTest,
  type NomMembre,
} from '../../tests/donnees-de-test.js';
import { JEUX_METEO, sourceMeteoSimulee } from '../../tests/fixtures/meteo.js';
import { EMAIL } from '../config/settings.js';
import { annulerReservation } from '../tools/annuler-reservation.js';
import { modifierReservation } from '../tools/modifier-reservation.js';
import { reserver } from '../tools/reserver.js';
import { TEXTES_ECHEC_EMAIL } from './envoyer.js';

let donnees: DonneesDeTest;
const fermetures: (() => Promise<void>)[] = [];

beforeEach(async () => {
  donnees = await preparerDonnees(); // vide aussi la boîte du Mailpit de test
  figerHorloge(MAINTENANT_TEST);
});

afterEach(async () => {
  await Promise.all(fermetures.splice(0).map((fermer) => fermer()));
  retablirHorloge();
});

type Origine = 'chat' | 'page' | 'confirmation';

/** Dépendances des outils : vers le Mailpit de test, ou vers l'envoi donné (en panne). */
function dependancesAvec(poste?: Poste) {
  const { dependances, fermer } = ouvrirDependances(sourceMeteoSimulee(JEUX_METEO.beauTemps), poste);
  fermetures.push(fermer);
  return dependances;
}

function profilDe(qui: NomMembre): 'membre' | 'responsable' {
  return qui === 'chef' ? 'responsable' : 'membre';
}

async function reserverPour(qui: NomMembre, creneauId: number, origine: Origine, poste?: Poste) {
  const reponse = await reserver({ creneauId }, identite(donnees.membres[qui], profilDe(qui), origine), dependancesAvec(poste));
  return reserverResultatSchema.parse(reponse.structuredContent);
}

async function annulerPour(qui: NomMembre, parametres: AnnulerReservationParametres, poste?: Poste) {
  const reponse = await annulerReservation(
    parametres,
    identite(donnees.membres[qui], profilDe(qui), 'confirmation'),
    dependancesAvec(poste),
  );
  return annulerReservationResultatSchema.parse(reponse.structuredContent);
}

const SALLE = '« Grimpe libre du dimanche » (séance libre), dimanche 13 décembre 2026, de 10:00 à 12:00, Liège, salle';
const FALAISE = '« Sortie à Freÿr » (sortie), lundi 14 décembre 2026, de 10:00 à 13:00, Rochers de Freÿr, falaise';
const SIGNATURE = '\n\nÀ bientôt,\nVerticalSquad Club';

describe('un e-mail après chaque écriture confirmée', () => {
  it('réservation : la confirmation part au membre, à l’adresse lue en base, depuis l’expéditeur des réglages', async () => {
    const resultat = await reserverPour('lea', donnees.creneaux.salleDemain, 'confirmation');
    expect(resultat.statut).toBe('reservee');
    expect(resultat.avertissements).toEqual([]);
    expect(await courriersRecus()).toEqual([
      {
        destinataires: ['lea@example.org'],
        de: 'ne-pas-repondre@verticalsquad.example',
        sujet: 'Réservation confirmée : Grimpe libre du dimanche',
        texte: `Bonjour Léa Martin,\n\nTa réservation est confirmée :\n${SALLE}.${SIGNATURE}`,
      },
    ]);
    expect(EMAIL.expediteur).toContain('<ne-pas-repondre@verticalsquad.example>');
  });

  it('le responsable qui réserve pour lui reçoit sa confirmation', async () => {
    await reserverPour('chef', donnees.creneaux.salleDemain, 'confirmation');
    const recus = await courriersRecus();
    expect(recus.map((courrier) => courrier.destinataires)).toEqual([['chef@example.org']]);
  });

  it('modification : un seul e-mail, avec la nouvelle séance et celle qui est annulée', async () => {
    const ancienne = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.salleDemain);
    const reponse = await modifierReservation(
      { reservationId: ancienne, creneauId: donnees.creneaux.falaise },
      identite(donnees.membres.lea, 'membre', 'confirmation'),
      dependancesAvec(),
    );
    expect(modifierReservationResultatSchema.parse(reponse.structuredContent).statut).toBe('modifiee');
    expect(await courriersRecus()).toEqual([
      {
        destinataires: ['lea@example.org'],
        de: 'ne-pas-repondre@verticalsquad.example',
        sujet: 'Réservation modifiée : Sortie à Freÿr',
        texte: `Bonjour Léa Martin,\n\nTa réservation est modifiée.\nNouvelle séance : ${FALAISE}.\nSéance annulée : ${SALLE}.${SIGNATURE}`,
      },
    ]);
  });

  it('annulation de plusieurs réservations : un seul e-mail, qui les liste toutes', async () => {
    const ids = [
      await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.salleDemain),
      await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.falaise),
    ];
    expect((await annulerPour('lea', { reservations: ids })).statut).toBe('annulees');
    const recus = await courriersRecus();
    expect(recus).toHaveLength(1);
    expect(recus[0]?.destinataires).toEqual(['lea@example.org']);
    expect(recus[0]?.sujet).toBe('2 réservations annulées');
    expect(recus[0]?.texte).toBe(`Bonjour Léa Martin,\n\nTes 2 réservations sont annulées :\n- ${SALLE}\n- ${FALAISE}${SIGNATURE}`);
  });

  it('le responsable annule pour un membre : l’avis va au membre, et à lui seul', async () => {
    const id = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.salleDemain);
    const resultat = await annulerPour('chef', { reservations: [id], membreViseId: donnees.membres.lea });
    expect(resultat.statut).toBe('annulees');
    expect(await courriersRecus()).toEqual([
      {
        destinataires: ['lea@example.org'],
        de: 'ne-pas-repondre@verticalsquad.example',
        sujet: 'Réservation annulée par le responsable : Grimpe libre du dimanche',
        texte: `Bonjour Léa Martin,\n\nLe responsable du club a annulé ta réservation :\n${SALLE}.${SIGNATURE}`,
      },
    ]);
  });
});

describe('aucun e-mail sans écriture', () => {
  it('vérification à blanc, depuis le chat ou une page', async () => {
    await reserverPour('lea', donnees.creneaux.salleDemain, 'chat');
    await reserverPour('lea', donnees.creneaux.salleDemain, 'page');
    expect(await courriersRecus()).toEqual([]);
  });

  it('refus après le clic : séance complète, rien d’écrit, rien d’envoyé', async () => {
    const resultat = await reserverPour('lea', donnees.creneaux.complet, 'confirmation');
    expect(resultat.statut).toBe('refusee');
    expect(await courriersRecus()).toEqual([]);
  });

  it('annulation refusée après le clic : séance dans moins de 24 h, rien d’envoyé', async () => {
    const id = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.murCeSoir);
    expect((await annulerPour('lea', { reservations: [id] })).statut).toBe('refusee');
    expect(await courriersRecus()).toEqual([]);
  });
});

describe('serveur d’e-mails en panne (décision du 14 décembre 2026)', () => {
  it('réservation : écrite quand même, la personne est prévenue, l’échec est journalisé sans l’adresse', async () => {
    const resultat = await reserverPour('lea', donnees.creneaux.salleDemain, 'confirmation', posteEnPanne());
    expect(resultat.statut).toBe('reservee');
    expect(resultat.avertissements).toEqual([TEXTES_ECHEC_EMAIL.reservation]);
    expect(resultat.avertissements[0]).toBe(
      'Problème technique : l’e-mail de confirmation n’a pas pu être envoyé, mais ta réservation est bien enregistrée dans tes séances.',
    );
    const ecrites = await reservationsActives();
    expect(ecrites.some((ligne) => ligne.creneau_id === String(donnees.creneaux.salleDemain))).toBe(true);

    const erreurs = (await lignesDuJournal('erreur')).filter((contenu) => contenu['source'] === 'email');
    expect(erreurs).toHaveLength(1);
    expect(erreurs[0]).toMatchObject({ source: 'email', sorte: 'reservation', destinataireId: donnees.membres.lea, essais: 3 });
    expect(typeof erreurs[0]?.['code']).toBe('string');
    expect(JSON.stringify(erreurs)).not.toContain('@');
  });

  it('modification : écrite quand même, avec le message prévu', async () => {
    const ancienne = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.salleDemain);
    const reponse = await modifierReservation(
      { reservationId: ancienne, creneauId: donnees.creneaux.falaise },
      identite(donnees.membres.lea, 'membre', 'confirmation'),
      dependancesAvec(posteEnPanne()),
    );
    const resultat = modifierReservationResultatSchema.parse(reponse.structuredContent);
    expect(resultat.statut).toBe('modifiee');
    expect(resultat.avertissements).toContain(TEXTES_ECHEC_EMAIL.modification);
    expect(await statutsDesReservations([ancienne])).toEqual(['annulee']);
  });

  it('annulation par le responsable : écrite quand même, le message nomme le membre', async () => {
    const ids = [
      await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.salleDemain),
      await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.falaise),
    ];
    const resultat = await annulerPour('chef', { reservations: ids, membreViseId: donnees.membres.lea }, posteEnPanne());
    expect(resultat.statut).toBe('annulees');
    expect(resultat.avertissements).toEqual([
      'Problème technique : l’e-mail d’avis à Léa Martin n’a pas pu être envoyé, mais les annulations sont bien enregistrées.',
    ]);
    expect(await statutsDesReservations(ids)).toEqual(['annulee', 'annulee']);
    const erreurs = (await lignesDuJournal('erreur')).filter((contenu) => contenu['source'] === 'email');
    expect(erreurs[0]).toMatchObject({ sorte: 'avis_annulation', destinataireId: donnees.membres.lea });
  });

  it('envoi qui lève une erreur inattendue : la réservation reste faite, la personne est prévenue, sans adresse au journal', async () => {
    const posteQuiPlante: Poste = { envoyer: () => Promise.reject(new Error('Panne imprévue pour lea@example.org')) };
    const resultat = await reserverPour('lea', donnees.creneaux.salleDemain, 'confirmation', posteQuiPlante);
    expect(resultat.statut).toBe('reservee');
    expect(resultat.avertissements).toEqual([TEXTES_ECHEC_EMAIL.reservation]);
    const erreurs = (await lignesDuJournal('erreur')).filter((contenu) => contenu['source'] === 'email');
    expect(erreurs).toEqual([
      {
        source: 'email',
        sorte: 'reservation',
        destinataireId: donnees.membres.lea,
        code: 'erreur_technique',
        message: 'Panne imprévue pour [adresse masquée]',
      },
    ]);
  });

  it('annulation par la personne elle-même : le message au singulier', async () => {
    const id = await ajouterReservationDeTest(donnees.membres.lea, donnees.creneaux.salleDemain);
    const resultat = await annulerPour('lea', { reservations: [id] }, posteEnPanne());
    expect(resultat.avertissements).toEqual([
      'Problème technique : l’e-mail de confirmation n’a pas pu être envoyé, mais ton annulation est bien enregistrée.',
    ]);
  });
});
