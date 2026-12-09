/**
 * Jeton signé que le back joint à chaque appel du serveur d'outils.
 * Il porte l'identité de la personne connectée, son profil et l'origine de la demande ; il expire vite.
 * SPEC.md, « Architecture », point 7, et « Garde-fous retenus » (serveur d'outils isolé).
 */
import { SignJWT, errors, jwtVerify } from 'jose';
// Import en espace de noms, forme recommandée par Zod 4 (voir packages/shared).
import * as z from 'zod';
import { profilSchema } from '@creno/shared';
import { maintenant } from './horloge.js';

/**
 * Origine d'une demande au serveur d'outils.
 * - chat : l'outil est demandé par le modèle ; une écriture n'y fait qu'une vérification à blanc ;
 * - page : une page du front (page du membre, administration) ;
 * - confirmation : le clic sur « Confirmer », seule origine qui permet d'écrire depuis le chat.
 */
export const ORIGINES_DEMANDE = ['chat', 'page', 'confirmation'] as const;
export const origineDemandeSchema = z.enum(ORIGINES_DEMANDE);
export type OrigineDemande = z.infer<typeof origineDemandeSchema>;

/** Qui demande, avec quel profil, et d'où. Vient toujours de la session, jamais du modèle. */
export const identiteSchema = z.strictObject({
  membreId: z.int().positive(),
  profil: profilSchema,
  origine: origineDemandeSchema,
});
export type Identite = z.infer<typeof identiteSchema>;

/** Émetteur et destinataire attendus : un jeton fait pour un autre service est refusé. */
const EMETTEUR = 'creno-back';
const DESTINATAIRE = 'creno-tools-server';

/** Signature HMAC-SHA256 : un seul secret partagé, connu du back et du serveur d'outils. */
const ALGORITHME = 'HS256';

/**
 * Longueur minimale du secret, en caractères. La norme de HS256 (RFC 7518, section 3.2)
 * exige une clé d'au moins 256 bits, soit 32 octets.
 */
export const LONGUEUR_MIN_SECRET = 32;

/** Raison du refus, pour le journal. Le détail n'est jamais renvoyé au modèle. */
export type RaisonRefusJeton = 'absent' | 'expire' | 'invalide';

/** Erreur levée quand un jeton est absent, expiré, mal signé ou mal formé. */
export class JetonInvalideError extends Error {
  readonly raison: RaisonRefusJeton;

  constructor(raison: RaisonRefusJeton, message: string) {
    super(message);
    this.name = 'JetonInvalideError';
    this.raison = raison;
  }
}

/** Contenu attendu d'un jeton vérifié. Les autres champs (iat, exp, iss, aud) sont contrôlés par jose. */
const contenuJetonSchema = z.object({
  sub: z.string().regex(/^[1-9]\d*$/),
  profil: profilSchema,
  origine: origineDemandeSchema,
});

/**
 * Transforme le secret de `.env` en clé de signature.
 * @throws Error si le secret est trop court : c'est une erreur de configuration, à corriger dans `.env`.
 */
function cleDeSignature(secret: string): Uint8Array {
  if (secret.length < LONGUEUR_MIN_SECRET) {
    throw new Error(
      `TOKEN_SECRET doit contenir au moins ${LONGUEUR_MIN_SECRET} caractères (voir .env.example).`,
    );
  }
  return new TextEncoder().encode(secret);
}

/**
 * Signe un jeton pour un appel du back au serveur d'outils.
 *
 * Appelé par le back à chaque appel, avec l'identité lue dans la session.
 * L'heure vient de l'horloge de server-kit, pour que les tests puissent la figer.
 *
 * @param identite membre connecté, profil et origine de la demande.
 * @param secret valeur de TOKEN_SECRET.
 * @param dureeSecondes durée de validité, lue dans les réglages du back (60 secondes selon la SPEC).
 * @returns le jeton, au format JWT.
 * @throws Error si l'identité est mal formée ou si le secret est trop court.
 */
export async function signerJeton(
  identite: Identite,
  secret: string,
  dureeSecondes: number,
): Promise<string> {
  const { membreId, profil, origine } = identiteSchema.parse(identite);
  const cle = cleDeSignature(secret);
  const emission = maintenant();
  const expiration = new Date(emission.getTime() + dureeSecondes * 1000);

  return new SignJWT({ profil, origine })
    .setProtectedHeader({ alg: ALGORITHME })
    .setSubject(String(membreId))
    .setIssuer(EMETTEUR)
    .setAudience(DESTINATAIRE)
    .setIssuedAt(emission)
    .setExpirationTime(expiration)
    .sign(cle);
}

/**
 * Vérifie un jeton reçu par le serveur d'outils et renvoie l'identité qu'il contient.
 *
 * Le serveur d'outils appelle cette fonction avant toute action : signature, algorithme,
 * émetteur, destinataire, date d'expiration et âge maximal sont contrôlés.
 * L'âge maximal est revérifié ici, pour qu'un jeton signé trop long par erreur soit quand même refusé.
 *
 * @param jeton le jeton reçu, éventuellement absent.
 * @param secret valeur de TOKEN_SECRET.
 * @param dureeMaxSecondes âge maximal accepté, lu dans les réglages du serveur d'outils.
 * @returns l'identité contenue dans le jeton.
 * @throws JetonInvalideError si le jeton est absent, expiré, mal signé ou mal formé.
 * @throws Error si le secret est trop court (erreur de configuration).
 */
export async function verifierJeton(
  jeton: string | undefined | null,
  secret: string,
  dureeMaxSecondes: number,
): Promise<Identite> {
  const cle = cleDeSignature(secret);
  if (!jeton) {
    throw new JetonInvalideError('absent', 'Jeton absent.');
  }

  try {
    const { payload } = await jwtVerify(jeton, cle, {
      algorithms: [ALGORITHME],
      issuer: EMETTEUR,
      audience: DESTINATAIRE,
      currentDate: maintenant(),
      maxTokenAge: dureeMaxSecondes,
      requiredClaims: ['sub', 'iat', 'exp'],
    });
    const contenu = contenuJetonSchema.safeParse(payload);
    if (!contenu.success) {
      throw new JetonInvalideError('invalide', 'Contenu du jeton invalide.');
    }
    return {
      membreId: Number(contenu.data.sub),
      profil: contenu.data.profil,
      origine: contenu.data.origine,
    };
  } catch (erreur) {
    if (erreur instanceof JetonInvalideError) {
      throw erreur;
    }
    if (erreur instanceof errors.JWTExpired) {
      throw new JetonInvalideError('expire', 'Jeton expiré.');
    }
    throw new JetonInvalideError('invalide', 'Jeton invalide.');
  }
}
