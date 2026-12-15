/**
 * Tests de l'envoi d'e-mails : nombre d'essais, pause, code d'erreur gardé sans le message.
 * Sans serveur SMTP : l'envoi réussi vers Mailpit est vérifié par les tests du serveur d'outils.
 */
import { describe, expect, it } from 'vitest';
import { creerPoste, essayerPlusieursFois } from './courrier.js';

/** Une erreur comme celles de nodemailer : un code, et un message qui peut contenir l'adresse. */
function erreurSmtp(code: string): Error {
  return Object.assign(new Error(`Échec pour lea.martin@example.org (${code})`), { code });
}

describe('essayerPlusieursFois', () => {
  it('un seul essai quand le premier réussit', async () => {
    let appels = 0;
    const envoi = await essayerPlusieursFois(() => {
      appels += 1;
      return Promise.resolve();
    }, 3, 0);
    expect(envoi).toEqual({ envoye: true, essais: 1 });
    expect(appels).toBe(1);
  });

  it('réessaie après un échec, et s’arrête dès que l’envoi réussit', async () => {
    let appels = 0;
    const envoi = await essayerPlusieursFois(() => {
      appels += 1;
      return appels < 3 ? Promise.reject(erreurSmtp('ECONNECTION')) : Promise.resolve();
    }, 3, 0);
    expect(envoi).toEqual({ envoye: true, essais: 3 });
    expect(appels).toBe(3);
  });

  it('après le dernier essai manqué : l’échec, avec le code de la dernière erreur seulement', async () => {
    let appels = 0;
    const envoi = await essayerPlusieursFois(() => {
      appels += 1;
      return Promise.reject(erreurSmtp(appels === 3 ? 'ETIMEDOUT' : 'ECONNECTION'));
    }, 3, 0);
    expect(envoi).toEqual({ envoye: false, essais: 3, code: 'ETIMEDOUT' });
    expect(appels).toBe(3);
    // Le message, qui contient l'adresse, n'est pas gardé.
    expect(JSON.stringify(envoi)).not.toContain('@');
  });

  it('une erreur sans code donne « inconnu »', async () => {
    const envoi = await essayerPlusieursFois(() => Promise.reject(new Error('panne')), 1, 0);
    expect(envoi).toEqual({ envoye: false, essais: 1, code: 'inconnu' });
  });

  it('attend la pause entre deux essais, pas après le dernier', async () => {
    const instants: number[] = [];
    const debut = performance.now();
    await essayerPlusieursFois(() => {
      instants.push(performance.now() - debut);
      return Promise.reject(erreurSmtp('ECONNECTION'));
    }, 3, 50);
    const fin = performance.now() - debut;
    expect(instants).toHaveLength(3);
    expect((instants[1] ?? 0) - (instants[0] ?? 0)).toBeGreaterThanOrEqual(45);
    expect((instants[2] ?? 0) - (instants[1] ?? 0)).toBeGreaterThanOrEqual(45);
    // Pas de pause après le troisième essai.
    expect(fin - (instants[2] ?? 0)).toBeLessThan(45);
  });
});

describe('creerPoste', () => {
  it('serveur SMTP injoignable : trois essais, puis l’échec, sans planter', async () => {
    // Port 9 sur la machine elle-même : rien n'y écoute, la connexion est refusée tout de suite.
    const poste = creerPoste({
      hote: '127.0.0.1',
      port: 9,
      expediteur: 'VerticalSquad Club <ne-pas-repondre@verticalsquad.example>',
      delaiMaxMs: 2_000,
      essaisMax: 3,
      pauseMs: 0,
    });
    const envoi = await poste.envoyer({ destinataire: 'lea.martin@example.org', sujet: 'Essai', texte: 'Essai' });
    expect(envoi.envoye).toBe(false);
    expect(envoi.essais).toBe(3);
  });
});
