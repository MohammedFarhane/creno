/**
 * Lecture et vérification des variables d'environnement du back.
 * Les secrets viennent de .env (par Docker Compose, ou par la configuration des tests) ; jamais du code.
 * Pour l'instant, une seule lecture : celle du script des comptes de démonstration.
 */
import * as z from 'zod';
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
  const resultat = envDemoSchema.safeParse(source);
  if (!resultat.success) {
    const noms = [...new Set(resultat.error.issues.map((probleme) => probleme.path.join('.')))];
    throw new Error(
      `Variables d'environnement manquantes ou invalides : ${noms.join(', ')} (voir .env.example ; ` +
        `DEMO_PASSWORD doit compter au moins ${LONGUEUR_MIN_MOT_DE_PASSE} caractères).`,
    );
  }
  return resultat.data;
}
