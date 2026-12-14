/**
 * Les textes écrits par le code tutoient, comme le bot (SPEC.md, « Le bot », décision du 14 décembre 2026).
 * Ce test parcourt le code des outils, des règles et des e-mails, hors commentaires, et refuse tout vouvoiement.
 * Il garde les textes d'une même réponse dans le même ton : un refus du serveur suivi d'un texte du back, par exemple.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
/** Dossiers dont les textes arrivent à la personne : résumés, refus, avertissements, e-mails. */
const DOSSIERS = ['tools', 'rules', 'mail'];
const VOUVOIEMENT = /\b(vous|votre|vos)\b/i;

/** Lignes de code d'un fichier, sans les lignes de commentaire. */
function lignesDeCode(fichier: string): { numero: number; texte: string }[] {
  return readFileSync(fichier, 'utf-8')
    .split('\n')
    .map((texte, index) => ({ numero: index + 1, texte }))
    .filter(({ texte }) => !/^\s*(\/\/|\/\*|\*)/.test(texte));
}

describe('tutoiement des textes écrits par le code', () => {
  it('aucun « vous », « votre » ni « vos » dans les outils, les règles et les e-mails', () => {
    const fautes: string[] = [];
    for (const dossier of DOSSIERS) {
      const entrees = readdirSync(join(SRC, dossier), { recursive: true, withFileTypes: true });
      for (const entree of entrees) {
        if (!entree.isFile() || !entree.name.endsWith('.ts') || entree.name.endsWith('.test.ts')) {
          continue;
        }
        const fichier = join(entree.parentPath, entree.name);
        for (const { numero, texte } of lignesDeCode(fichier)) {
          if (VOUVOIEMENT.test(texte)) {
            fautes.push(`${relative(SRC, fichier)}:${numero}: ${texte.trim()}`);
          }
        }
      }
    }
    expect(fautes).toEqual([]);
  });
});
