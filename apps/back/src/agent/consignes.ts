/**
 * Consignes du bot : le fichier prompts/system.md, complété par le code avec la personne connectée,
 * la date et le contact du responsable (SPEC.md, « Le bot » et « Données personnelles minimales »).
 */
import { readFileSync } from 'node:fs';
import { FUSEAU_HORAIRE, jourBruxelles } from '@creno/server-kit';
import { LIBELLES_NIVEAU, LIBELLES_PROFIL, type Niveau, type Profil } from '@creno/shared';
import { TELEPHONE_RESPONSABLE } from '../config/settings.js';

/** Le modèle des consignes, lu une fois au démarrage. La compilation le copie à côté de ce fichier. */
const MODELE_CONSIGNES = readFileSync(new URL('./prompts/system.md', import.meta.url), 'utf-8');

const FORMAT_DATE = new Intl.DateTimeFormat('fr-BE', {
  timeZone: FUSEAU_HORAIRE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/**
 * Écrit les consignes envoyées au modèle pour une personne et un instant.
 *
 * Seul le prénom part vers le modèle, pas le nom ni l'e-mail : il suffit pour un ton chaleureux.
 * La date est donnée par le code, pour que « demain » ou « samedi » se calculent sans deviner.
 *
 * @throws Error si une case du modèle reste vide : un oubli dans system.md doit se voir tout de suite.
 */
export function consignesSysteme(personne: { nom: string; profil: Profil; niveau: Niveau | null }, instant: Date): string {
  const valeurs: Record<string, string> = {
    PRENOM: personne.nom.split(' ')[0] ?? personne.nom,
    PROFIL: LIBELLES_PROFIL[personne.profil],
    NIVEAU:
      personne.niveau === null
        ? 'aucun : en tant que responsable, la personne peut réserver tout créneau, quel que soit le niveau requis'
        : LIBELLES_NIVEAU[personne.niveau],
    DATE: FORMAT_DATE.format(instant),
    JOUR: jourBruxelles(instant),
    TELEPHONE: TELEPHONE_RESPONSABLE,
  };
  const consignes = MODELE_CONSIGNES.replace(/\{\{([A-Z]+)\}\}/g, (caseEntiere, nom: string) => valeurs[nom] ?? caseEntiere);
  if (consignes.includes('{{')) {
    throw new Error('Consignes du bot : une case du modèle system.md n’a pas de valeur.');
  }
  return consignes;
}
