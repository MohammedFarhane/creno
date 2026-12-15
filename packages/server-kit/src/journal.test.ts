/**
 * Tests du journal, avec une fausse base qui enregistre les requêtes reçues.
 * Ils vérifient que la requête est paramétrée, horodatée par l'horloge, et qu'aucun secret n'est écrit.
 * Le test contre la vraie table `journal` viendra avec les migrations (sous-étape 1.5).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { figerHorloge, retablirHorloge } from './horloge.js';
import { creerJournal, masquerSecrets, messageDErreur, type Requeteur } from './journal.js';

interface Appel {
  texte: string;
  valeurs: unknown[];
}

/** Fausse base : elle retient chaque requête au lieu de l'exécuter. */
function fausseBase(): Requeteur & { appels: Appel[] } {
  const appels: Appel[] = [];
  return {
    appels,
    async query(texte: string, valeurs: unknown[] = []) {
      appels.push({ texte, valeurs });
      return { rowCount: 1 };
    },
  };
}

const SECRET_JETON = 'secret-de-test-assez-long-pour-hs256-0123456789';

beforeEach(() => {
  figerHorloge('2026-12-12T10:00:00+01:00');
});

afterEach(() => {
  retablirHorloge();
});

describe('creerJournal', () => {
  it('écrit une ligne par une requête paramétrée, sans coller le contenu dans le SQL', async () => {
    const base = fausseBase();
    const journal = creerJournal(base, []);
    await journal.ecrire({
      type: 'message_recu',
      conversationId: '3b1f0c2e-8a4d-4f5e-9c6b-2d7e8f9a0b1c',
      membreId: 7,
      contenu: { texte: "'); DROP TABLE journal; --" },
    });

    expect(base.appels).toHaveLength(1);
    const appel = base.appels[0]!;
    expect(appel.texte).toContain('INSERT INTO journal');
    expect(appel.texte).not.toContain('DROP TABLE');
    expect(appel.texte).not.toMatch(/\bDELETE\b|\bUPDATE\b/);
    expect(appel.valeurs).toHaveLength(9);
  });

  it('horodate avec l’horloge de server-kit', async () => {
    const base = fausseBase();
    await creerJournal(base, []).ecrire({
      type: 'erreur',
      conversationId: null,
      membreId: null,
      contenu: { message: 'Open-Meteo indisponible' },
    });
    expect(base.appels[0]!.valeurs[0]).toEqual(new Date('2026-12-12T09:00:00Z'));
  });

  it('garde les tokens et le coût d’un appel au modèle', async () => {
    const base = fausseBase();
    await creerJournal(base, []).ecrire({
      type: 'appel_modele',
      conversationId: '3b1f0c2e-8a4d-4f5e-9c6b-2d7e8f9a0b1c',
      membreId: 7,
      contenu: { stopReason: 'tool_use', usage: { input_tokens: 1200, output_tokens: 80 } },
      modele: 'claude-haiku-5-5',
      tokensEntree: 1200,
      tokensSortie: 80,
      coutDollars: 0.00016,
    });
    const valeurs = base.appels[0]!.valeurs;
    expect(valeurs.slice(5)).toEqual(['claude-haiku-5-5', 1200, 80, 0.00016]);
    expect(JSON.parse(valeurs[4] as string)).toEqual({
      stopReason: 'tool_use',
      usage: { input_tokens: 1200, output_tokens: 80 },
    });
  });

  it('masque les secrets avant l’écriture', async () => {
    const base = fausseBase();
    await creerJournal(base, [SECRET_JETON]).ecrire({
      type: 'appel_outil',
      conversationId: null,
      membreId: 7,
      contenu: { outil: 'lister_creneaux', entetes: { authorization: 'Bearer abc' }, note: SECRET_JETON },
    });
    const ecrit = base.appels[0]!.valeurs[4] as string;
    expect(ecrit).not.toContain('Bearer abc');
    expect(ecrit).not.toContain(SECRET_JETON);
  });

  it('propage une erreur de la base : jamais d’échec silencieux', async () => {
    const baseEnPanne: Requeteur = {
      async query() {
        throw new Error('connexion perdue');
      },
    };
    await expect(
      creerJournal(baseEnPanne, []).ecrire({
        type: 'erreur',
        conversationId: null,
        membreId: null,
        contenu: null,
      }),
    ).rejects.toThrow('connexion perdue');
  });
});

describe('masquerSecrets', () => {
  it('masque les champs au nom sensible, quelle que soit leur écriture', () => {
    expect(
      masquerSecrets({
        motDePasse: 'Grimpe-2026!',
        password: 'p',
        DB_BACK_PASSWORD: 'q',
        mot_de_passe_hache: 'x',
        jeton_activation: 'y',
        TOKEN_SECRET: 'z',
        apiKey: 'w',
        nom: 'Léa',
      }),
    ).toEqual({
      motDePasse: '[masqué]',
      password: '[masqué]',
      DB_BACK_PASSWORD: '[masqué]',
      mot_de_passe_hache: '[masqué]',
      jeton_activation: '[masqué]',
      TOKEN_SECRET: '[masqué]',
      apiKey: '[masqué]',
      nom: 'Léa',
    });
  });

  it('ne masque pas les compteurs de tokens', () => {
    expect(masquerSecrets({ tokensEntree: 12, input_tokens: 12 })).toEqual({
      tokensEntree: 12,
      input_tokens: 12,
    });
  });

  it('masque une clé Anthropic, un JWT ou un hachage argon2 cachés dans un texte', () => {
    const texte =
      'clé sk-ant-api03-AbCdEf123456_xyz, jeton eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI3In0.c2lnbmF0dXJl, ' +
      'hachage $argon2id$v=19$m=65536,t=3,p=4$c2VsJGJhbGFuY2U$aGFjaGU';
    const masque = masquerSecrets(texte) as string;
    expect(masque).not.toContain('sk-ant-');
    expect(masque).not.toContain('eyJ');
    expect(masque).not.toContain('$argon2');
    expect(masque).toContain('[masqué]');
  });

  it('masque la valeur exacte d’un secret connu, à n’importe quelle profondeur', () => {
    const valeur = { messages: [{ texte: `voici ${SECRET_JETON}` }] };
    expect(JSON.stringify(masquerSecrets(valeur, [SECRET_JETON]))).not.toContain(SECRET_JETON);
  });

  it('ignore un « secret » trop court, pour ne pas masquer des mots ordinaires', () => {
    expect(masquerSecrets('le chat dort', ['chat'])).toBe('le chat dort');
  });

  it('ne modifie pas la valeur d’origine', () => {
    const origine = { motDePasse: 'Grimpe-2026!' };
    masquerSecrets(origine);
    expect(origine.motDePasse).toBe('Grimpe-2026!');
  });
});

describe('messageDErreur', () => {
  it('rend le message d’une Error, sans le préfixe « Error: »', () => {
    expect(messageDErreur(new Error('connexion refusée'))).toBe('connexion refusée');
  });

  it('rend le texte de tout autre objet lancé', () => {
    expect(messageDErreur('délai dépassé')).toBe('délai dépassé');
    expect(messageDErreur(404)).toBe('404');
  });
});
