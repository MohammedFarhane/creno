/** Tests de la liste blanche des outils (SPEC.md, « Outils et périmètre de chaque outil »). */
import { describe, expect, it } from 'vitest';
import { outilsPermis, verifierAppel } from './tool-policy.js';

describe('outils présentés au modèle', () => {
  it('membre : lister_creneaux et reserver', () => {
    expect(outilsPermis('membre').map((outil) => outil.name)).toEqual(['lister_creneaux', 'reserver']);
  });

  it('responsable : lister_creneaux seulement (il ne réserve pas)', () => {
    expect(outilsPermis('responsable').map((outil) => outil.name)).toEqual(['lister_creneaux']);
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

  it('outil inconnu : refusé', () => {
    expect(verifierAppel('membre', 'supprimer_reservation', {})).toMatchObject({ permis: false, raison: 'outil_inconnu' });
  });

  it('outil d’un autre profil : refusé', () => {
    expect(verifierAppel('responsable', 'reserver', { creneauId: 4 })).toMatchObject({ permis: false, raison: 'outil_interdit' });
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
