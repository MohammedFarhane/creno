/**
 * Test à 100 % : l'heure se lit à un seul endroit, l'horloge de server-kit (CLAUDE.md, règle n° 10).
 * Il parcourt le code des serveurs et refuse toute lecture directe de l'heure du système.
 * `new Date(valeur)` reste permis : il convertit une valeur, il ne lit pas l'heure.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const RACINE = fileURLToPath(new URL('../../../../', import.meta.url));
/** Dossiers de code serveur : les deux serveurs et leur outillage commun. */
const DOSSIERS = ['packages/server-kit/src', 'apps/tools-server/src', 'apps/back/src'];
const SEUL_FICHIER_PERMIS = 'packages/server-kit/src/horloge.ts';
const LECTURES_INTERDITES = [/new Date\(\s*\)/, /\bDate\.now\(/];

/** Tous les fichiers .ts d'un dossier, sous-dossiers compris, sauf les tests. */
function fichiersTs(dossier: string): string[] {
  const chemin = join(RACINE, dossier);
  // Pas de try/catch : un dossier mal nommé doit faire échouer le test, pas le faire passer sans rien lire.
  const entrees = readdirSync(chemin, { recursive: true, withFileTypes: true });
  return entrees
    .filter((entree) => entree.isFile() && entree.name.endsWith('.ts') && !entree.name.endsWith('.test.ts'))
    .map((entree) => relative(RACINE, join(entree.parentPath, entree.name)).replaceAll('\\', '/'));
}

describe('horloge unique', () => {
  it('aucun fichier serveur ne lit l’heure du système, sauf horloge.ts', () => {
    const fichiers = DOSSIERS.flatMap(fichiersTs);
    expect(fichiers.length).toBeGreaterThan(0);

    const fautifs = fichiers
      .filter((fichier) => fichier !== SEUL_FICHIER_PERMIS)
      .filter((fichier) => {
        const code = readFileSync(join(RACINE, fichier), 'utf8');
        return LECTURES_INTERDITES.some((motif) => motif.test(code));
      });
    expect(fautifs).toEqual([]);
  });

  it('le test sait reconnaître une lecture interdite', () => {
    expect(LECTURES_INTERDITES.some((motif) => motif.test('const t = Date.now();'))).toBe(true);
    expect(LECTURES_INTERDITES.some((motif) => motif.test('const d = new Date();'))).toBe(true);
    expect(LECTURES_INTERDITES.some((motif) => motif.test('const d = new Date(valeur);'))).toBe(false);
  });
});
