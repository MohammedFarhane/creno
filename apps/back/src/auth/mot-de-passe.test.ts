/** Tests du hachage des mots de passe (argon2id). */
import { describe, expect, it } from 'vitest';
import { hacherMotDePasse, verifierMotDePasse } from './mot-de-passe.js';

describe('hacherMotDePasse et verifierMotDePasse', () => {
  it('produit une empreinte argon2id, qui ne contient pas le mot de passe', async () => {
    const empreinte = await hacherMotDePasse('un-mot-de-passe-solide');
    expect(empreinte.startsWith('$argon2id$')).toBe(true);
    expect(empreinte).not.toContain('un-mot-de-passe-solide');
  });

  it('accepte le bon mot de passe, refuse les autres', async () => {
    const empreinte = await hacherMotDePasse('un-mot-de-passe-solide');
    expect(await verifierMotDePasse(empreinte, 'un-mot-de-passe-solide')).toBe(true);
    expect(await verifierMotDePasse(empreinte, 'un-mot-de-passe-Solide')).toBe(false);
    expect(await verifierMotDePasse(empreinte, '')).toBe(false);
  });

  it('deux empreintes du même mot de passe diffèrent (sel tiré au hasard)', async () => {
    expect(await hacherMotDePasse('meme-mot-de-passe')).not.toBe(await hacherMotDePasse('meme-mot-de-passe'));
  });

  it('une empreinte illisible compte comme un refus, sans erreur', async () => {
    expect(await verifierMotDePasse('pas-une-empreinte', 'peu importe')).toBe(false);
  });
});
