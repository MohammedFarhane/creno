/**
 * Hachage des mots de passe avec argon2id (SPEC.md, « Garde-fous retenus », Connexion).
 * La base ne garde que l'empreinte, jamais le mot de passe. Les mêmes fonctions servent
 * aux comptes de démonstration et, à la sous-étape 1.8, à la connexion.
 */
import argon2 from 'argon2';

/**
 * Calcule l'empreinte d'un mot de passe. Chaque appel tire un sel au hasard : deux empreintes
 * du même mot de passe sont différentes, ce qui empêche de repérer deux comptes au même mot de passe.
 * Réglages d'argon2 par défaut : 64 Mio de mémoire, 3 passes, 4 fils.
 *
 * @returns une chaîne qui commence par `$argon2id$` et contient le sel et les réglages.
 */
export function hacherMotDePasse(motDePasse: string): Promise<string> {
  return argon2.hash(motDePasse, { type: argon2.argon2id });
}

/**
 * Vérifie un mot de passe contre son empreinte. Une empreinte illisible compte comme un refus :
 * on ne laisse jamais entrer sur une erreur.
 */
export async function verifierMotDePasse(empreinte: string, motDePasse: string): Promise<boolean> {
  try {
    return await argon2.verify(empreinte, motDePasse);
  } catch {
    return false;
  }
}
