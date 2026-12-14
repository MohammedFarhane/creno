/** Tests de la liste blanche des outils (SPEC.md, « Outils et périmètre de chaque outil »). */
import { describe, expect, it } from 'vitest';
import { outilsPermis, verifierAppel } from './tool-policy.js';

const OUTILS_MEMBRE = ['lister_creneaux', 'reserver', 'mes_reservations', 'annuler_reservation', 'modifier_reservation'];
const OUTILS_RESPONSABLE = [
  ...OUTILS_MEMBRE,
  'lister_lieux',
  'liste_membres',
  'liste_inscrits',
  'ajouter_creneau',
  'modifier_creneau',
  'annuler_creneau',
];

describe('outils présentés au modèle', () => {
  it('membre : les créneaux, et ses réservations à voir, annuler ou modifier', () => {
    expect(outilsPermis('membre').map((outil) => outil.name)).toEqual(OUTILS_MEMBRE);
  });

  it('responsable : les mêmes outils, plus les lieux, les membres, les inscrits et ses créneaux à ajouter, modifier ou annuler', () => {
    expect(outilsPermis('responsable').map((outil) => outil.name)).toEqual(OUTILS_RESPONSABLE);
  });

  it('membreViseId : présenté au responsable seulement, pour mes_reservations et annuler_reservation', () => {
    const avecMembreVise = (profil: 'membre' | 'responsable') =>
      outilsPermis(profil)
        .filter((outil) => Object.keys(outil.input_schema.properties ?? {}).includes('membreViseId'))
        .map((outil) => outil.name);
    expect(avecMembreVise('membre')).toEqual([]);
    expect(avecMembreVise('responsable')).toEqual(['mes_reservations', 'annuler_reservation']);
  });

  it('le modèle d’un membre ne lit jamais le nom membreViseId, même dans une description', () => {
    expect(JSON.stringify(outilsPermis('membre'))).not.toContain('membreViseId');
    const descriptions = outilsPermis('responsable').filter((outil) => outil.description?.includes('membreViseId'));
    expect(descriptions.map((outil) => outil.name)).toEqual(['mes_reservations', 'annuler_reservation', 'liste_membres', 'liste_inscrits']);
  });

  it('les schémas refusent toute clé en trop, et ne demandent jamais d’identité', () => {
    for (const outil of outilsPermis('membre')) {
      expect(outil.input_schema.type).toBe('object');
      expect(outil.input_schema).toMatchObject({ additionalProperties: false });
      expect(JSON.stringify(outil.input_schema)).not.toMatch(/membre|profil|identite/i);
    }
  });
});

describe('vérification d’un appel demandé par le modèle', () => {
  it('appel permis : paramètres validés', () => {
    expect(verifierAppel('membre', 'reserver', { creneauId: 4 })).toEqual({ permis: true, parametres: { creneauId: 4 } });
  });

  it('outils du responsable demandés pour un membre : interdits, même sans paramètre', () => {
    expect(verifierAppel('membre', 'liste_membres', {})).toMatchObject({ permis: false, raison: 'outil_interdit' });
    expect(verifierAppel('membre', 'lister_lieux', {})).toMatchObject({ permis: false, raison: 'outil_interdit' });
    expect(verifierAppel('membre', 'liste_inscrits', { creneauId: 4 })).toMatchObject({ permis: false, raison: 'outil_interdit' });
    expect(verifierAppel('responsable', 'liste_inscrits', { creneauId: 4 })).toEqual({ permis: true, parametres: { creneauId: 4 } });
    expect(verifierAppel('responsable', 'liste_membres', { profil: 'membre' })).toMatchObject({ permis: false });
  });

  it('écritures des créneaux demandées pour un membre : interdites ; pour le responsable, statut glissé refusé', () => {
    expect(verifierAppel('membre', 'annuler_creneau', { creneauId: 4 })).toMatchObject({ permis: false, raison: 'outil_interdit' });
    expect(verifierAppel('membre', 'modifier_creneau', { creneauId: 4, nombrePlaces: 1 })).toMatchObject({
      permis: false,
      raison: 'outil_interdit',
    });
    expect(verifierAppel('responsable', 'annuler_creneau', { creneauId: 4 })).toEqual({ permis: true, parametres: { creneauId: 4 } });
    expect(verifierAppel('responsable', 'modifier_creneau', { creneauId: 4, statut: 'annule' })).toMatchObject({
      permis: false,
      raison: 'parametres_invalides',
    });
  });

  it('outil inconnu : refusé', () => {
    expect(verifierAppel('membre', 'supprimer_reservation', {})).toMatchObject({ permis: false, raison: 'outil_inconnu' });
  });

  it('membreViseId glissé par le modèle d’un membre : refusé, quel que soit l’outil', () => {
    expect(verifierAppel('membre', 'mes_reservations', { membreViseId: 2 })).toMatchObject({ permis: false, raison: 'parametres_invalides' });
    expect(verifierAppel('membre', 'annuler_reservation', { reservations: 'toutes', membreViseId: 2 })).toMatchObject({
      permis: false,
      raison: 'parametres_invalides',
    });
    expect(verifierAppel('membre', 'modifier_reservation', { reservationId: 1, creneauId: 4, membreViseId: 2 })).toMatchObject({
      permis: false,
      raison: 'parametres_invalides',
    });
  });

  it('membreViseId du responsable : accepté, puis revérifié par le serveur d’outils', () => {
    expect(verifierAppel('responsable', 'annuler_reservation', { reservations: [3, 5], membreViseId: 2 })).toEqual({
      permis: true,
      parametres: { reservations: [3, 5], membreViseId: 2 },
    });
    // modifier_reservation n'accepte jamais de membre visé : le responsable ne modifie que ses propres réservations.
    expect(verifierAppel('responsable', 'modifier_reservation', { reservationId: 1, creneauId: 4, membreViseId: 2 })).toMatchObject({
      permis: false,
    });
  });

  it('annuler_reservation : « toutes » ou une liste non vide, rien d’autre', () => {
    expect(verifierAppel('membre', 'annuler_reservation', { reservations: 'toutes' })).toMatchObject({ permis: true });
    expect(verifierAppel('membre', 'annuler_reservation', { reservations: [] })).toMatchObject({ permis: false });
    expect(verifierAppel('membre', 'annuler_reservation', { reservations: 'tout le club' })).toMatchObject({ permis: false });
  });

  it('identifiant de membre glissé dans les paramètres : refusé', () => {
    expect(verifierAppel('membre', 'reserver', { creneauId: 4, membreId: 2 })).toMatchObject({
      permis: false,
      raison: 'parametres_invalides',
    });
  });

  it('paramètre au mauvais format : refusé', () => {
    expect(verifierAppel('membre', 'reserver', { creneauId: '4; DROP TABLE' })).toMatchObject({ permis: false });
    expect(verifierAppel('membre', 'lister_creneaux', { du: 'demain' })).toMatchObject({ permis: false });
  });

  it('le nom de l’outil se compare exactement, sans tenir compte d’un prototype', () => {
    expect(verifierAppel('membre', 'constructor', {})).toMatchObject({ permis: false, raison: 'outil_inconnu' });
    expect(verifierAppel('membre', 'Reserver', { creneauId: 4 })).toMatchObject({ permis: false, raison: 'outil_inconnu' });
  });
});
