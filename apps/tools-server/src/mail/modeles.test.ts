/**
 * Tests des modèles d'e-mail : le texte exact, en tutoiement, rempli seulement par le code.
 * Fonctions pures : ni base, ni Mailpit. SPEC.md, « Par e-mail » (décisions du 14 décembre 2026).
 */
import { describe, expect, it } from 'vitest';
import type { SeanceADecrire } from '../tools/commun.js';
import {
  modeleAnnulation,
  modeleAvisAnnulation,
  modeleAvisCreneauAnnule,
  modeleAvisCreneauModifie,
  modeleModification,
  modeleReservation,
} from './modeles.js';

const SALLE: SeanceADecrire = {
  titre: 'Grimpe libre du dimanche',
  type: 'libre',
  debut: new Date('2026-12-13T10:00:00+01:00'),
  fin: new Date('2026-12-13T12:00:00+01:00'),
  site: 'Liège',
  espace: 'salle',
};

const FALAISE: SeanceADecrire = {
  titre: 'Sortie à Freÿr',
  type: 'sortie',
  debut: new Date('2026-12-14T10:00:00+01:00'),
  fin: new Date('2026-12-14T13:00:00+01:00'),
  site: 'Rochers de Freÿr',
  espace: 'falaise',
};

const LIGNE_SALLE = '« Grimpe libre du dimanche » (séance libre), dimanche 13 décembre 2026, de 10:00 à 12:00, Liège, salle';
const LIGNE_FALAISE = '« Sortie à Freÿr » (sortie), lundi 14 décembre 2026, de 10:00 à 13:00, Rochers de Freÿr, falaise';

describe('modèles des e-mails', () => {
  it('réservation confirmée', () => {
    expect(modeleReservation('Léa Martin', SALLE)).toEqual({
      sujet: 'Réservation confirmée : Grimpe libre du dimanche',
      texte: `Bonjour Léa Martin,\n\nTa réservation est confirmée :\n${LIGNE_SALLE}.\n\nÀ bientôt,\nVerticalSquad Club`,
    });
  });

  it('réservation modifiée : la nouvelle séance, puis celle qui est annulée', () => {
    expect(modeleModification('Léa Martin', SALLE, FALAISE)).toEqual({
      sujet: 'Réservation modifiée : Sortie à Freÿr',
      texte:
        'Bonjour Léa Martin,\n\nTa réservation est modifiée.\n' +
        `Nouvelle séance : ${LIGNE_FALAISE}.\nSéance annulée : ${LIGNE_SALLE}.\n\nÀ bientôt,\nVerticalSquad Club`,
    });
  });

  it('une annulation : la séance sur une ligne', () => {
    expect(modeleAnnulation('Léa Martin', [SALLE])).toEqual({
      sujet: 'Réservation annulée : Grimpe libre du dimanche',
      texte: `Bonjour Léa Martin,\n\nTa réservation est annulée :\n${LIGNE_SALLE}.\n\nÀ bientôt,\nVerticalSquad Club`,
    });
  });

  it('plusieurs annulations : une séance par ligne', () => {
    expect(modeleAnnulation('Léa Martin', [SALLE, FALAISE])).toEqual({
      sujet: '2 réservations annulées',
      texte: `Bonjour Léa Martin,\n\nTes 2 réservations sont annulées :\n- ${LIGNE_SALLE}\n- ${LIGNE_FALAISE}\n\nÀ bientôt,\nVerticalSquad Club`,
    });
  });

  it('avis au membre : une réservation annulée par le responsable', () => {
    expect(modeleAvisAnnulation('Léa Martin', [SALLE])).toEqual({
      sujet: 'Réservation annulée par le responsable : Grimpe libre du dimanche',
      texte: `Bonjour Léa Martin,\n\nLe responsable du club a annulé ta réservation :\n${LIGNE_SALLE}.\n\nÀ bientôt,\nVerticalSquad Club`,
    });
  });

  it('avis au membre : plusieurs réservations annulées par le responsable', () => {
    expect(modeleAvisAnnulation('Léa Martin', [SALLE, FALAISE])).toEqual({
      sujet: '2 réservations annulées par le responsable',
      texte:
        `Bonjour Léa Martin,\n\nLe responsable du club a annulé tes 2 réservations :\n- ${LIGNE_SALLE}\n- ${LIGNE_FALAISE}` +
        '\n\nÀ bientôt,\nVerticalSquad Club',
    });
  });

  it('avis à un inscrit : le responsable a annulé la séance', () => {
    expect(modeleAvisCreneauAnnule('Léa Martin', SALLE)).toEqual({
      sujet: 'Séance annulée : Grimpe libre du dimanche',
      texte:
        `Bonjour Léa Martin,\n\nLe responsable du club a annulé cette séance, et donc ta réservation :\n${LIGNE_SALLE}.` +
        '\n\nÀ bientôt,\nVerticalSquad Club',
    });
  });

  it('avis à un inscrit : le responsable a modifié la séance, seulement ce qui change, réservation gardée', () => {
    const changements = ['Horaire : dimanche 13 décembre 2026, de 14:00 à 16:00 (au lieu de dimanche 13 décembre 2026, de 10:00 à 12:00)'];
    expect(modeleAvisCreneauModifie('Léa Martin', SALLE, changements)).toEqual({
      sujet: 'Séance modifiée : Grimpe libre du dimanche',
      texte:
        `Bonjour Léa Martin,\n\nLe responsable du club a modifié une séance que tu as réservée :\n${LIGNE_SALLE}.\n\n` +
        `Ce qui change :\n- ${changements[0]}\n\nTa réservation est gardée.\n\nÀ bientôt,\nVerticalSquad Club`,
    });
  });

  it('aucun texte en vouvoiement dans les e-mails', () => {
    const tous = [
      modeleReservation('Léa Martin', SALLE),
      modeleModification('Léa Martin', SALLE, FALAISE),
      modeleAnnulation('Léa Martin', [SALLE, FALAISE]),
      modeleAvisAnnulation('Léa Martin', [SALLE]),
      modeleAvisCreneauAnnule('Léa Martin', SALLE),
      modeleAvisCreneauModifie('Léa Martin', SALLE, ['Places : 10 (au lieu de 8)']),
    ];
    for (const modele of tous) {
      expect(`${modele.sujet}\n${modele.texte}`).not.toMatch(/\b(vous|votre|vos)\b/i);
    }
  });
});
