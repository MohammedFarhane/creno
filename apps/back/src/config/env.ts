/**
 * Lecture et vérification des variables d'environnement du back.
 * Les secrets viennent de .env (par Docker Compose, ou par la configuration des tests) ; jamais du code.
 * Deux lectures : celle du script des comptes de démonstration, et celle du serveur HTTP du back.
 */
import * as z from 'zod';
import { LONGUEUR_MIN_SECRET } from '@creno/server-kit';
import { LONGUEUR_MIN_MOT_DE_PASSE } from './settings.js';

const texteRequis = z.string().min(1);

const envDemoSchema = z.object({
  DB_HOST: texteRequis,
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_NAME: texteRequis,
  DB_BACK_PASSWORD: texteRequis,
  DEMO_PASSWORD: z.string().min(LONGUEUR_MIN_MOT_DE_PASSE),
});
export type EnvDemo = z.infer<typeof envDemoSchema>;

/**
 * Lit les variables du script des comptes de démonstration. Il se connecte avec le compte creno_back,
 * seul autorisé à écrire dans la table des membres.
 *
 * En cas d'erreur, le message cite seulement le nom des variables en cause, jamais leur valeur :
 * un mot de passe trop court ne doit pas s'afficher dans la console.
 *
 * @param source variables d'environnement (process.env par défaut ; les tests en passent d'autres).
 * @throws Error si une variable manque ou est invalide.
 */
export function lireEnvDemo(source: NodeJS.ProcessEnv = process.env): EnvDemo {
  return lire(
    envDemoSchema,
    source,
    ` ; DEMO_PASSWORD doit compter au moins ${LONGUEUR_MIN_MOT_DE_PASSE} caractères`,
  );
}

const envServeurSchema = z.object({
  DB_HOST: texteRequis,
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_NAME: texteRequis,
  DB_BACK_PASSWORD: texteRequis,
  /** Port d'écoute du back, sur le réseau interne de Docker. */
  BACK_PORT: z.coerce.number().int().positive().default(3200),
  /** Adresse d'écoute : 127.0.0.1 sur le poste, 0.0.0.0 dans son conteneur. */
  BACK_BIND_HOST: texteRequis.default('127.0.0.1'),
  /** Adresse du front, seule origine permise pour les routes qui écrivent (SPEC.md, « Garde-fous retenus », Session). */
  FRONT_ORIGIN: z.url().default('http://localhost:8080'),
  /** Clé d'API Anthropic, fournie par le centre de formation. */
  ANTHROPIC_API_KEY: texteRequis,
  /** Secret de signature du jeton joint à chaque appel du serveur d'outils. */
  TOKEN_SECRET: z.string().min(LONGUEUR_MIN_SECRET),
  /** Adresse du serveur MCP. Dans Docker : http://tools-server:3100/mcp. */
  TOOLS_URL: z.url().default('http://127.0.0.1:3100/mcp'),
});
export type EnvServeur = z.infer<typeof envServeurSchema>;

/**
 * Lit les variables du serveur HTTP du back. Il se connecte avec le compte creno_back,
 * appelle Claude avec la clé d'API et le serveur d'outils avec le secret du jeton.
 *
 * @param source variables d'environnement (process.env par défaut).
 * @throws Error qui nomme les variables en cause, jamais leur valeur.
 */
export function lireEnvServeur(source: NodeJS.ProcessEnv = process.env): EnvServeur {
  return lire(envServeurSchema, source, '');
}

/** Valide les variables ; en cas d'erreur, le message nomme les variables, jamais leur valeur. */
function lire<T>(schema: z.ZodType<T>, source: NodeJS.ProcessEnv, precision: string): T {
  const resultat = schema.safeParse(source);
  if (!resultat.success) {
    const noms = [...new Set(resultat.error.issues.map((probleme) => probleme.path.join('.')))];
    throw new Error(`Variables d'environnement manquantes ou invalides : ${noms.join(', ')} (voir .env.example${precision}).`);
  }
  return resultat.data;
}
