/**
 * Lecture et vérification des variables d'environnement du serveur d'outils.
 * Les secrets viennent de .env (par Docker Compose, ou par la configuration des tests) ; jamais du code.
 * Deux lectures : celle du programme de migration (compte administrateur) et celle du serveur MCP (compte creno_tools).
 */
// Import en espace de noms, forme recommandée par Zod 4 (voir packages/shared).
import * as z from 'zod';
import { LONGUEUR_MIN_SECRET } from '@creno/server-kit';

const texteRequis = z.string().min(1);

const envMigrationSchema = z.object({
  DB_HOST: texteRequis,
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_NAME: texteRequis,
  POSTGRES_USER: texteRequis.default('postgres'),
  POSTGRES_PASSWORD: texteRequis,
  DB_BACK_PASSWORD: texteRequis,
  DB_TOOLS_PASSWORD: texteRequis,
});
export type EnvMigration = z.infer<typeof envMigrationSchema>;

/**
 * Lit les variables nécessaires au programme de migration.
 *
 * En cas d'erreur, le message cite seulement le nom des variables en cause, jamais leur valeur :
 * il peut finir dans les journaux de Docker.
 *
 * @param source variables d'environnement (process.env par défaut ; les tests en passent d'autres).
 * @throws Error si une variable manque ou est invalide.
 */
export function lireEnvMigration(source: NodeJS.ProcessEnv = process.env): EnvMigration {
  const resultat = envMigrationSchema.safeParse(source);
  if (!resultat.success) {
    const noms = [...new Set(resultat.error.issues.map((probleme) => probleme.path.join('.')))];
    throw new Error(`Variables d'environnement manquantes ou invalides : ${noms.join(', ')} (voir .env.example).`);
  }
  return resultat.data;
}

const envServeurSchema = z.object({
  DB_HOST: texteRequis,
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_NAME: texteRequis,
  DB_TOOLS_PASSWORD: texteRequis,
  TOKEN_SECRET: z.string().min(LONGUEUR_MIN_SECRET),
  /** Port d'écoute du serveur MCP, sur le réseau interne de Docker. */
  TOOLS_PORT: z.coerce.number().int().positive().default(3100),
  /** Adresse d'écoute : 127.0.0.1 sur le poste, 0.0.0.0 dans son conteneur. */
  TOOLS_BIND_HOST: texteRequis.default('127.0.0.1'),
  /** Serveur d'e-mails : Mailpit, sur le réseau interne de Docker. Ce n'est pas un secret. */
  SMTP_HOST: texteRequis,
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
});
export type EnvServeur = z.infer<typeof envServeurSchema>;

/**
 * Lit les variables nécessaires au serveur MCP. Il se connecte avec le compte creno_tools,
 * jamais avec le compte administrateur.
 *
 * @param source variables d'environnement (process.env par défaut).
 * @throws Error qui nomme les variables en cause, jamais leur valeur.
 */
export function lireEnvServeur(source: NodeJS.ProcessEnv = process.env): EnvServeur {
  const resultat = envServeurSchema.safeParse(source);
  if (!resultat.success) {
    const noms = [...new Set(resultat.error.issues.map((probleme) => probleme.path.join('.')))];
    throw new Error(`Variables d'environnement manquantes ou invalides : ${noms.join(', ')} (voir .env.example).`);
  }
  return resultat.data;
}

const envDemoSchema = z.object({
  DB_HOST: texteRequis,
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_NAME: texteRequis,
  DB_TOOLS_PASSWORD: texteRequis,
});
export type EnvDemo = z.infer<typeof envDemoSchema>;

/**
 * Lit les variables du script des créneaux de démonstration. Il se connecte avec le compte creno_tools,
 * comme le serveur MCP : la porte unique vers les créneaux est respectée.
 *
 * @param source variables d'environnement (process.env par défaut).
 * @throws Error qui nomme les variables en cause, jamais leur valeur.
 */
export function lireEnvDemo(source: NodeJS.ProcessEnv = process.env): EnvDemo {
  const resultat = envDemoSchema.safeParse(source);
  if (!resultat.success) {
    const noms = [...new Set(resultat.error.issues.map((probleme) => probleme.path.join('.')))];
    throw new Error(`Variables d'environnement manquantes ou invalides : ${noms.join(', ')} (voir .env.example).`);
  }
  return resultat.data;
}
