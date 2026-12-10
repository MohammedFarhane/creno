/**
 * Tests de l'empreinte d'une action en attente : stable quel que soit l'ordre des clés,
 * différente dès qu'un élément de l'action change, impossible à refaire sans la clé.
 */
import { describe, expect, it } from 'vitest';
import { empreinteAction, empreinteValide, type ContenuAction } from './empreinte.js';

const SECRET = 'cle-des-tests-de-l-empreinte-0123456789';
const ACTION: ContenuAction = {
  membreId: 1,
  conversationId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  outil: 'reserver',
  parametres: { creneauId: 12 },
};

describe('empreinte d’une action', () => {
  it('64 caractères hexadécimaux, toujours les mêmes pour la même action', () => {
    expect(empreinteAction(ACTION, SECRET)).toMatch(/^[0-9a-f]{64}$/);
    expect(empreinteAction({ ...ACTION }, SECRET)).toBe(empreinteAction(ACTION, SECRET));
  });

  it('l’ordre des clés ne compte pas, à toute profondeur (la base range les clés à sa façon)', () => {
    const a = { ...ACTION, parametres: { du: '2026-12-13', au: '2026-12-14', filtre: { b: 1, a: [2, 3] } } };
    const b = { ...ACTION, parametres: { filtre: { a: [2, 3], b: 1 }, au: '2026-12-14', du: '2026-12-13' } };
    expect(empreinteAction(a, SECRET)).toBe(empreinteAction(b, SECRET));
  });

  it('change dès que le membre, la conversation, l’outil ou un paramètre change', () => {
    const reference = empreinteAction(ACTION, SECRET);
    for (const variante of [
      { ...ACTION, membreId: 2 },
      { ...ACTION, conversationId: '00000000-0000-4000-8000-000000000000' },
      { ...ACTION, outil: 'annuler' },
      { ...ACTION, parametres: { creneauId: 13 } },
      { ...ACTION, parametres: { creneauId: '12' } },
      { ...ACTION, parametres: { creneauId: 12, membreId: 2 } },
    ]) {
      expect(empreinteAction(variante, SECRET)).not.toBe(reference);
    }
  });

  it('sans la clé, impossible de refaire l’empreinte : une autre clé donne une autre empreinte', () => {
    expect(empreinteAction(ACTION, 'une-autre-cle-tout-aussi-longue-0123456')).not.toBe(empreinteAction(ACTION, SECRET));
  });

  it('empreinteValide : vrai pour l’action d’origine, faux pour une action modifiée', () => {
    const empreinte = empreinteAction(ACTION, SECRET);
    expect(empreinteValide(ACTION, empreinte, SECRET)).toBe(true);
    expect(empreinteValide({ ...ACTION, parametres: { creneauId: 99 } }, empreinte, SECRET)).toBe(false);
  });
});
