/** Tests de la lecture des variables du back : un mot de passe trop court est refusé sans être affiché. */
import { describe, expect, it } from 'vitest';
import { lireEnvDemo } from './env.js';

const BASE = { DB_HOST: 'localhost', DB_NAME: 'creno', DB_BACK_PASSWORD: 'mot-de-passe-du-compte' };

describe('lireEnvDemo', () => {
  it('accepte un mot de passe de démonstration de 12 caractères', () => {
    expect(lireEnvDemo({ ...BASE, DEMO_PASSWORD: 'douze-signes' }).DEMO_PASSWORD).toBe('douze-signes');
  });

  it('refuse 11 caractères, en nommant la variable sans afficher sa valeur', () => {
    const tropCourt = 'onze-signes';
    expect(() => lireEnvDemo({ ...BASE, DEMO_PASSWORD: tropCourt })).toThrow(/DEMO_PASSWORD/);
    expect(() => lireEnvDemo({ ...BASE, DEMO_PASSWORD: tropCourt })).not.toThrow(new RegExp(tropCourt));
  });

  it('nomme toutes les variables manquantes', () => {
    expect(() => lireEnvDemo({})).toThrow(/DB_HOST, DB_NAME, DB_BACK_PASSWORD, DEMO_PASSWORD/);
  });
});
