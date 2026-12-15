/**
 * Les réglages du back restent identiques à ceux qu'ils doivent refléter : la SPEC et les réglages
 * du serveur d'outils. SPEC.md reste sur le poste de l'auteur, hors de Git : sur une copie neuve
 * du dépôt (ou dans le conteneur des tests), le test qui la lit est sauté, pas raté.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DUREE_JETON_SECONDES as DUREE_JETON_OUTILS, EMAIL } from '../../../tools-server/src/config/settings.js';
import { DELAI_APPEL_OUTIL_SECONDES, DUREE_JETON_SECONDES, MODELE } from './settings.js';

const SPEC = new URL('../../../../SPEC.md', import.meta.url);

describe('réglages du back', () => {
  it.skipIf(!existsSync(SPEC))('le modèle est celui de la SPEC', () => {
    expect(readFileSync(SPEC, 'utf8')).toContain(`\`${MODELE}\``);
  });

  it('le jeton signé par le back vit aussi longtemps que le serveur d’outils l’accepte', () => {
    expect(DUREE_JETON_SECONDES).toBe(DUREE_JETON_OUTILS);
  });

  it('un appel au serveur d’outils laisse le temps à tous les essais d’envoi d’un e-mail', () => {
    const pireEnvoiMs = EMAIL.essaisMax * EMAIL.delaiMaxMs + (EMAIL.essaisMax - 1) * EMAIL.pauseMs;
    expect(pireEnvoiMs).toBeLessThan(DELAI_APPEL_OUTIL_SECONDES * 1000);
  });
});
