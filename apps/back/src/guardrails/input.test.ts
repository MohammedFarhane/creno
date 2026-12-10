/** Tests du garde-fou d'entrée : 1 000 caractères au plus, aucune clé en trop. */
import { MESSAGE_MAX_CARACTERES } from '@creno/shared';
import { describe, expect, it } from 'vitest';
import { lireMessage } from './input.js';

describe('message reçu', () => {
  it('accepte 1 000 caractères, sans les espaces autour', () => {
    expect(lireMessage({ message: `  ${'a'.repeat(MESSAGE_MAX_CARACTERES)}  ` })).toEqual({
      accepte: true,
      message: 'a'.repeat(MESSAGE_MAX_CARACTERES),
    });
  });

  it('refuse 1 001 caractères', () => {
    expect(lireMessage({ message: 'a'.repeat(MESSAGE_MAX_CARACTERES + 1) })).toMatchObject({ accepte: false, raison: 'trop_long' });
  });

  it('refuse un message vide', () => {
    expect(lireMessage({ message: '   ' })).toMatchObject({ accepte: false, raison: 'vide' });
  });

  it('refuse une conversation ou une identité envoyée par le navigateur', () => {
    expect(lireMessage({ message: 'Bonjour', conversationId: 'abc' })).toMatchObject({ accepte: false, raison: 'invalide' });
    expect(lireMessage({ message: 'Bonjour', membreId: 2 })).toMatchObject({ accepte: false, raison: 'invalide' });
  });

  it('refuse un corps qui n’est pas un objet', () => {
    expect(lireMessage(null)).toMatchObject({ accepte: false, raison: 'invalide' });
    expect(lireMessage('Bonjour')).toMatchObject({ accepte: false, raison: 'invalide' });
  });
});
