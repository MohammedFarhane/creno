/**
 * Écriture dans la table `journal` : chaque message, appel au modèle, appel d'outil, clic, refus,
 * limite et erreur y est ajouté, avec son horodatage, ses tokens et son coût.
 * Les secrets sont masqués avant l'écriture. SPEC.md, « Tables techniques » et « Traçabilité ».
 */
import { maintenant } from './horloge.js';

/** Types d'événement du journal (SPEC.md, « Règles de la table journal »). */
export const TYPES_EVENEMENT = [
  'message_recu',
  'reponse_bot',
  'appel_modele',
  'appel_outil',
  'clic_bouton',
  'refus_garde_fou',
  'limite_atteinte',
  'erreur',
] as const;
export type TypeEvenement = (typeof TYPES_EVENEMENT)[number];

/**
 * Ce dont le journal a besoin pour écrire : une fonction `query` paramétrée.
 * Le Pool de la bibliothèque `pg` la fournit ; les tests en donnent une fausse.
 */
export interface Requeteur {
  query(texte: string, valeurs?: unknown[]): Promise<unknown>;
}

/** Une ligne à ajouter au journal. L'horodatage est ajouté par le journal lui-même. */
export interface EntreeJournal {
  type: TypeEvenement;
  /** Conversation concernée, ou null hors du chat (connexion, page). */
  conversationId: string | null;
  /** Personne connectée, ou null avant la connexion. */
  membreId: number | null;
  /** Données de l'événement. Elles sont enregistrées en JSON, après masquage des secrets. */
  contenu: unknown;
  /** Pour un appel au modèle : identifiant du modèle, tokens et coût en dollars. */
  modele?: string | null;
  tokensEntree?: number | null;
  tokensSortie?: number | null;
  coutDollars?: number | null;
}

/** Le journal : il ne sait qu'ajouter des lignes, comme le permettent les droits de la base. */
export interface Journal {
  ecrire(entree: EntreeJournal): Promise<void>;
}

const MASQUE = '[masqué]';

/**
 * Noms de champs dont la valeur n'est jamais écrite, comparés sans majuscules ni séparateurs
 * (« mot_de_passe », « motDePasse » et « MOT-DE-PASSE » donnent tous « motdepasse »).
 */
const CHAMPS_SENSIBLES = new Set([
  'motdepassehache',
  'passwd',
  'jeton',
  'jetonactivation',
  'token',
  'cle',
  'cleapi',
  'authorization',
  'cookie',
  'setcookie',
]);

/** Formes de secrets reconnaissables à l'intérieur d'un texte. */
const MOTIFS_SENSIBLES: readonly RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{8,}/g, // clé d'API Anthropic
  /eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, // jeton JWT
  /\$argon2(?:id|i|d)\$[^\s"']+/g, // mot de passe haché
];

/** Un secret plus court est ignoré, pour ne pas masquer des mots ordinaires par erreur. */
const LONGUEUR_MIN_SECRET_CONNU = 8;

function estChampSensible(nom: string): boolean {
  const normalise = nom.toLowerCase().replace(/[^a-z0-9]/g, '');
  // Les fins de nom couvrent le nom seul (« password ») et ses variantes (« dbPassword », « ancienMotDePasse »).
  return (
    CHAMPS_SENSIBLES.has(normalise) ||
    normalise.endsWith('password') ||
    normalise.endsWith('motdepasse') ||
    normalise.endsWith('secret') ||
    normalise.endsWith('apikey')
  );
}

function masquerTexte(texte: string, secretsConnus: readonly string[]): string {
  let resultat = texte;
  for (const secret of secretsConnus) {
    if (secret.length >= LONGUEUR_MIN_SECRET_CONNU) {
      resultat = resultat.split(secret).join(MASQUE);
    }
  }
  for (const motif of MOTIFS_SENSIBLES) {
    resultat = resultat.replace(motif, MASQUE);
  }
  return resultat;
}

/**
 * Renvoie une copie de la valeur où chaque secret est remplacé par « [masqué] ».
 *
 * Trois protections : les champs au nom sensible (mot de passe, jeton, clé…), les valeurs
 * exactes des secrets de `.env`, et les formes reconnaissables (clé Anthropic, JWT, hachage argon2).
 * Le journal garde les conversations un an : aucun secret ne doit y entrer (SPEC.md, « Règles de la table journal »).
 *
 * @param valeur texte, nombre, tableau ou objet simple, à n'importe quelle profondeur. Une `Date` ou une `Error`
 *   deviendrait `{}` : passer leur texte (par exemple avec `messageDErreur`).
 * @param secretsConnus valeurs des secrets de `.env` (clé d'API, secret du jeton, mots de passe de la base).
 */
export function masquerSecrets(valeur: unknown, secretsConnus: readonly string[] = []): unknown {
  if (typeof valeur === 'string') {
    return masquerTexte(valeur, secretsConnus);
  }
  if (Array.isArray(valeur)) {
    return valeur.map((element) => masquerSecrets(element, secretsConnus));
  }
  if (valeur !== null && typeof valeur === 'object') {
    const copie: Record<string, unknown> = {};
    for (const [nom, contenu] of Object.entries(valeur)) {
      copie[nom] = estChampSensible(nom) ? MASQUE : masquerSecrets(contenu, secretsConnus);
    }
    return copie;
  }
  return valeur;
}

/**
 * Le texte d'une erreur attrapée, pour le journal ou la console : son message si c'est une `Error`, sinon sa valeur
 * écrite en texte (en JavaScript, on peut lancer n'importe quoi, pas seulement une `Error`).
 */
export function messageDErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : String(erreur);
}

const REQUETE_AJOUT = `
  INSERT INTO journal
    (horodatage, type_evenement, conversation_id, membre_id, contenu,
     modele, tokens_entree, tokens_sortie, cout_dollars)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`;

/**
 * Crée le journal d'un serveur (back ou serveur d'outils).
 *
 * La requête est écrite à l'avance et paramétrée : le contenu n'est jamais collé dans le SQL.
 * L'horodatage vient de l'horloge de server-kit.
 * Une erreur d'écriture est propagée à l'appelant : jamais d'échec silencieux.
 *
 * @param requeteur connexion à la base, avec le compte du serveur (droit d'ajout sur `journal`).
 * @param secretsConnus valeurs des secrets de `.env`, à masquer partout où elles apparaîtraient.
 */
export function creerJournal(
  requeteur: Requeteur,
  secretsConnus: readonly string[],
): Journal {
  return {
    async ecrire(entree: EntreeJournal): Promise<void> {
      const contenu = JSON.stringify(masquerSecrets(entree.contenu ?? null, secretsConnus));
      await requeteur.query(REQUETE_AJOUT, [
        maintenant(),
        entree.type,
        entree.conversationId,
        entree.membreId,
        contenu,
        entree.modele ?? null,
        entree.tokensEntree ?? null,
        entree.tokensSortie ?? null,
        entree.coutDollars ?? null,
      ]);
    },
  };
}
