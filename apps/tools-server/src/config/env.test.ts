/**
 * Tests de la lecture des variables du serveur d'outils : valeurs par défaut, variables manquantes nommées,
 * secret trop court refusé sans que sa valeur apparaisse dans le message.
 */
import { LONGUEUR_MIN_SECRET } from '@creno/server-kit';
import { describe, expect, it } from 'vitest';
import { lireEnvDemo, lireEnvMigration, lireEnvServeur } from './env.js';

const BASE = { DB_HOST: 'localhost', DB_NAME: 'creno', DB_TOOLS_PASSWORD: 'mot-de-passe-du-compte' };
const SERVEUR = { ...BASE, TOKEN_SECRET: 's'.repeat(LONGUEUR_MIN_SECRET), SMTP_HOST: 'mailpit' };

describe('lireEnvServeur', () => {
  it('accepte les variables requises et complète les autres par leur valeur par défaut', () => {
    const env = lireEnvServeur(SERVEUR);
    expect(env.DB_PORT).toBe(5432);
    expect(env.TOOLS_PORT).toBe(3100);
    expect(env.TOOLS_BIND_HOST).toBe('127.0.0.1');
    expect(env.SMTP_PORT).toBe(1025);
  });

  it('refuse un secret trop court, en nommant la variable sans afficher sa valeur', () => {
    const tropCourt = 'c'.repeat(LONGUEUR_MIN_SECRET - 1);
    expect(() => lireEnvServeur({ ...SERVEUR, TOKEN_SECRET: tropCourt })).toThrow(/TOKEN_SECRET/);
    expect(() => lireEnvServeur({ ...SERVEUR, TOKEN_SECRET: tropCourt })).not.toThrow(new RegExp(tropCourt));
  });
});

describe('lireEnvMigration', () => {
  it('nomme toutes les variables manquantes', () => {
    expect(() => lireEnvMigration({})).toThrow(
      /DB_HOST, DB_NAME, POSTGRES_PASSWORD, DB_BACK_PASSWORD, DB_TOOLS_PASSWORD/,
    );
  });
});

describe('lireEnvDemo', () => {
  it('se contente de la base et du compte creno_tools', () => {
    expect(lireEnvDemo(BASE).DB_TOOLS_PASSWORD).toBe('mot-de-passe-du-compte');
  });
});
