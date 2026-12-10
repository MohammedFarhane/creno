/**
 * Consignes du bot : le fichier prompts/system.md, complété par le code avec la personne connectée,
 * la date et le contact du responsable, donné aux membres seulement (SPEC.md, « Le bot », « Validation humaine »
 * et « Données personnelles minimales »).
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
        ? 'aucun ; le niveau requis ne compte pas pour elle : elle peut réserver tout créneau'
        : LIBELLES_NIVEAU[personne.niveau],
    DATE: FORMAT_DATE.format(instant),
    JOUR: jourBruxelles(instant),
    // Le responsable est lui-même le contact de repli : lui donner son propre numéro n'aurait pas de sens.
    CONTACT:
      personne.profil === 'responsable'
        ? 'Quand tu ne peux pas traiter une demande, dis-le simplement. La personne connectée est le responsable du club : ne lui donne aucun contact.'
        : `Quand tu ne peux pas traiter une demande, donne ce contact, et aucun autre : le responsable du club, au ${TELEPHONE_RESPONSABLE}.`,
  };
  const consignes = MODELE_CONSIGNES.replace(/\{\{([A-Z]+)\}\}/g, (caseEntiere, nom: string) => valeurs[nom] ?? caseEntiere);
  if (consignes.includes('{{')) {
    throw new Error('Consignes du bot : une case du modèle system.md n’a pas de valeur.');
  }
  return consignes;
}
