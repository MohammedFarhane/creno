/**
 * Les réglages du back restent identiques à ceux qu'ils doivent refléter : la SPEC et les réglages
 * du serveur d'outils.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DUREE_JETON_SECONDES as DUREE_JETON_OUTILS } from '../../../tools-server/src/config/settings.js';
import { DUREE_JETON_SECONDES, MODELE } from './settings.js';

const lire = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), 'utf8');

describe('réglages du back', () => {
  it('le modèle est celui de la SPEC', () => {
    expect(lire('../../../../SPEC.md')).toContain(`\`${MODELE}\``);
  });

  it('le jeton signé par le back vit aussi longtemps que le serveur d’outils l’accepte', () => {
    expect(DUREE_JETON_SECONDES).toBe(DUREE_JETON_OUTILS);
  });
});
