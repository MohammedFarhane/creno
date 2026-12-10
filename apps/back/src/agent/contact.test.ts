/** Tests du contact de repli dans les textes écrits par le code (SPEC.md, « Validation humaine »). */
import { describe, expect, it } from 'vitest';
import { TELEPHONE_RESPONSABLE } from '../config/settings.js';
import { avecContact } from './contact.js';

describe('avecContact', () => {
  it('un membre reçoit le numéro du responsable, après le texte', () => {
    expect(avecContact('Réessaie plus tard.', 'membre')).toBe(
      `Réessaie plus tard. Si c'est urgent, joins le responsable du club au ${TELEPHONE_RESPONSABLE}.`,
    );
  });

  it('le responsable reçoit le texte seul : il est lui-même le contact', () => {
    expect(avecContact('Réessaie plus tard.', 'responsable')).toBe('Réessaie plus tard.');
  });
});
