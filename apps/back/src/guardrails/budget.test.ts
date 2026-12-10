/**
 * Tests du calcul du coût d'un appel (SPEC.md, « Modèle » et « Gestion des erreurs et limites d'exécution »).
 * Les plafonds eux-mêmes sont vérifiés sur la vraie base, dans tests/chat.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { coutAppel } from './budget.js';

const usage = (entree: number, sortie: number, cacheEcrit: number | null = null, cacheLu: number | null = null) => ({
  input_tokens: entree,
  output_tokens: sortie,
  cache_creation_input_tokens: cacheEcrit,
  cache_read_input_tokens: cacheLu,
});

describe('coût d’un appel à Haiku 5.5', () => {
  it('tarif normal : 0,10 $ par million en entrée, 0,50 $ en sortie', () => {
    // 50 000 × 0,10 $ + 10 000 × 0,50 $, par million : 0,005 $ + 0,005 $.
    expect(coutAppel(usage(50_000, 10_000))).toMatchObject({ coutDollars: 0.01 });
    expect(coutAppel(usage(3000, 400))).toEqual({ tokensEntree: 3000, tokensSortie: 400, coutDollars: 0.0005 });
  });

  it('100 000 tokens en entrée : encore le tarif normal', () => {
    expect(coutAppel(usage(100_000, 0)).coutDollars).toBe(0.01);
  });

  it('au-delà de 100 000 tokens en entrée : toute la demande au tarif long (0,50 $ et 2,50 $)', () => {
    // 100 002 × 0,50 $ + 1 000 × 2,50 $, par million : 0,050001 $ + 0,0025 $.
    expect(coutAppel(usage(100_002, 1000)).coutDollars).toBe(0.052501);
    expect(coutAppel(usage(1_000_000, 1_000_000)).coutDollars).toBe(3);
  });

  it('les tokens du cache comptent comme des tokens d’entrée au plein tarif, et pour le seuil', () => {
    expect(coutAppel(usage(10, 0, 60_000, 40_000))).toMatchObject({ tokensEntree: 100_010, coutDollars: 0.050005 });
  });

  it('arrondi à six décimales, comme la colonne du journal', () => {
    expect(coutAppel(usage(1, 1)).coutDollars).toBe(0.000001);
  });
});
