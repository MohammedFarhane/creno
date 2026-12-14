/**
 * Tests de la configuration Docker (SPEC.md, « Docker » et « Architecture », point 6).
 * Ils lisent `docker compose config --no-interpolate` : la configuration telle qu'écrite, sans lire .env,
 * donc sans aucun secret. Ils lisent aussi les Dockerfile et le .dockerignore. Aucun conteneur n'est lancé.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const RACINE = fileURLToPath(new URL('../../../../', import.meta.url));

interface PortPublie {
  readonly host_ip?: string;
  readonly published?: string;
  readonly target: number;
}

interface Service {
  readonly image?: string;
  readonly ports?: PortPublie[];
  readonly profiles?: string[];
  readonly environment?: Record<string, string | null>;
  readonly depends_on?: Record<string, { condition: string }>;
  readonly networks?: Record<string, unknown>;
  readonly build?: { readonly target?: string };
}

/** La configuration de tous les conteneurs, y compris ceux des profils « test » et « demo ». */
function lireConfiguration(): Record<string, Service> {
  const sortie = execFileSync(
    'docker',
    ['compose', '--profile', 'test', '--profile', 'demo', 'config', '--no-interpolate', '--format', 'json'],
    { cwd: RACINE, encoding: 'utf8' },
  );
  return (JSON.parse(sortie) as { services: Record<string, Service> }).services;
}

const services = lireConfiguration();

/** Lit un fichier du dépôt. */
function lire(chemin: string): string {
  return readFileSync(new URL(chemin, `file:///${RACINE.replaceAll('\\', '/')}`), 'utf8');
}

describe('ports ouverts sur le poste', () => {
  it('seulement le front (8080), Mailpit (8025), la base de test (55432) et le Mailpit de test (51025, 58025), sur 127.0.0.1', () => {
    const publies = Object.entries(services).flatMap(([nom, service]) =>
      (service.ports ?? []).map((port) => ({ nom, hote: port.host_ip, port: port.published })),
    );
    expect(publies.sort((a, b) => a.nom.localeCompare(b.nom))).toEqual([
      { nom: 'front', hote: '127.0.0.1', port: '8080' },
      { nom: 'mailpit', hote: '127.0.0.1', port: '8025' },
      { nom: 'mailpit-test', hote: '127.0.0.1', port: '51025' },
      { nom: 'mailpit-test', hote: '127.0.0.1', port: '58025' },
      { nom: 'postgres-test', hote: '127.0.0.1', port: '55432' },
    ]);
  });

  it('le back, le serveur d’outils et PostgreSQL n’ont aucun port ouvert', () => {
    for (const nom of ['back', 'tools-server', 'postgres']) {
      expect(services[nom]?.ports ?? []).toEqual([]);
    }
  });

  it('la base de test et la démo ne démarrent jamais avec « docker compose up » (profils)', () => {
    expect(services['postgres-test']?.profiles).toEqual(['test']);
    expect(services['mailpit-test']?.profiles).toEqual(['test']);
    expect(services['tests']?.profiles).toEqual(['test']);
    expect(services['demo-comptes']?.profiles).toEqual(['demo']);
    expect(services['demo-creneaux']?.profiles).toEqual(['demo']);
  });
});

describe('ordre de démarrage', () => {
  it('les migrations attendent PostgreSQL ; le back et le serveur d’outils attendent leur réussite', () => {
    expect(services['migrations']?.depends_on?.['postgres']?.condition).toBe('service_healthy');
    expect(services['tools-server']?.depends_on?.['migrations']?.condition).toBe('service_completed_successfully');
    expect(services['back']?.depends_on?.['migrations']?.condition).toBe('service_completed_successfully');
  });

  it('le conteneur des tests attend que la base de test et le Mailpit de test soient prêts', () => {
    expect(services['tests']?.depends_on?.['postgres-test']?.condition).toBe('service_healthy');
    expect(services['tests']?.depends_on?.['mailpit-test']?.condition).toBe('service_healthy');
  });

  it('le serveur d’outils envoie ses e-mails à Mailpit, sur le réseau interne', () => {
    expect(services['tools-server']?.environment?.['SMTP_HOST']).toBe('mailpit');
    expect(services['tools-server']?.environment?.['SMTP_PORT']).toBe('1025');
  });
});

describe('secrets', () => {
  it('chaque secret vient de .env par ${…}, jamais écrit dans docker-compose.yml', () => {
    const secrets = Object.entries(services).flatMap(([nom, service]) =>
      Object.entries(service.environment ?? {})
        .filter(([variable]) => /PASSWORD|SECRET|KEY/.test(variable))
        .map(([variable, valeur]) => ({ nom, variable, depuisEnv: valeur?.startsWith(`\${${variable}:?`) ?? false })),
    );
    expect(secrets.length).toBeGreaterThan(0);
    expect(secrets.filter((secret) => !secret.depuisEnv)).toEqual([]);
  });

  it('le mot de passe administrateur de PostgreSQL ne va qu’aux deux bases, aux migrations et au conteneur des tests', () => {
    const avecMotDePasseAdmin = Object.entries(services)
      .filter(([, service]) => service.environment?.['POSTGRES_PASSWORD'] !== undefined)
      .map(([nom]) => nom)
      .sort();
    expect(avecMotDePasseAdmin).toEqual(['migrations', 'postgres', 'postgres-test', 'tests']);
  });

  it('le conteneur des tests ne peut pas joindre la base de l’application : réseaux séparés', () => {
    // Le conteneur des tests connaît le mot de passe administrateur (il remet la base de test à zéro).
    // Il n'est que sur le réseau « tests », avec postgres-test ; la base de l'application n'y est pas.
    expect(Object.keys(services['tests']?.networks ?? {})).toEqual(['tests']);
    expect(Object.keys(services['postgres-test']?.networks ?? {})).toEqual(['tests']);
    expect(Object.keys(services['mailpit-test']?.networks ?? {})).toEqual(['tests']);
    const surLeReseauDesTests = Object.entries(services)
      .filter(([, service]) => Object.keys(service.networks ?? {}).includes('tests'))
      .map(([nom]) => nom)
      .sort();
    expect(surLeReseauDesTests).toEqual(['mailpit-test', 'postgres-test', 'tests']);
  });

  it('.env n’entre jamais dans une image', () => {
    expect(lire('.dockerignore').split(/\r?\n/)).toContain('.env');
  });
});

describe('images', () => {
  it('les images venues de Docker Hub ont une version figée, jamais « latest »', () => {
    const externes = Object.values(services)
      .map((service) => service.image ?? '')
      .filter((image) => !image.startsWith('creno-'));
    expect(externes.length).toBeGreaterThan(0);
    for (const image of externes) {
      expect(image).toMatch(/:v?\d+\.\d+\.\d+/);
    }
  });

  it('chaque Dockerfile part d’une image à version figée et lance son programme sans droits d’administrateur', () => {
    for (const partie of ['tools-server', 'back', 'front']) {
      const dockerfile = lire(`apps/${partie}/Dockerfile`);
      const bases = [...dockerfile.matchAll(/^FROM (\S+)/gm)].map((ligne) => ligne[1] ?? '');
      for (const base of bases) {
        expect(base).toMatch(/:\d+\.\d+\.\d+-/);
      }
      // Dernière étape : soit « USER node », soit l'image nginx « unprivileged », qui tourne déjà sans droits.
      const derniereEtape = dockerfile.slice(dockerfile.lastIndexOf('\nFROM '));
      const sansDroits = /^USER node$/m.test(derniereEtape) || /^FROM nginxinc\/nginx-unprivileged:/m.test(derniereEtape);
      expect(sansDroits, partie).toBe(true);
    }
  });

  it('l’étape « tests » du serveur d’outils reste avant l’étape finale, qui lance le serveur', () => {
    // Docker construit la dernière étape par défaut : si l'étape « tests » passait en dernier,
    // le conteneur du serveur d'outils lancerait les tests au lieu du serveur.
    const dockerfile = lire('apps/tools-server/Dockerfile');
    const derniereEtape = dockerfile.slice(dockerfile.lastIndexOf('\nFROM '));
    expect(derniereEtape).not.toMatch(/ AS tests$/m);
    expect(derniereEtape).toMatch(/^CMD \["node", "dist\/server\.js"\]$/m);
    expect(services['tests']?.build?.target).toBe('tests');
    for (const nom of ['tools-server', 'migrations']) {
      expect(services[nom]?.build?.target, nom).toBeUndefined();
    }
  });
});
