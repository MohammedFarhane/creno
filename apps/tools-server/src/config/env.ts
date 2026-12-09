/**
 * Lecture et vérification des variables d'environnement du serveur d'outils.
 * Les secrets viennent de .env (par Docker Compose, ou par la configuration des tests) ; jamais du code.
 * Pour l'instant : seulement ce dont le programme de migration a besoin. Le reste arrive à la sous-étape 1.6.
 */
// Import en espace de noms, forme recommandée par Zod 4 (voir packages/shared).
import * as z from 'zod';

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
