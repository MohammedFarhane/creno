/**
 * Lecture de la boîte du Mailpit de test, par son API (version 1.34.1) : les tests vérifient chaque e-mail
 * réellement reçu, son destinataire et son texte. L'adresse de l'API est imposée par vitest.config.ts.
 */

/** Un e-mail tel que Mailpit l'a reçu. */
export interface CourrierRecu {
  readonly destinataires: string[];
  readonly de: string;
  readonly sujet: string;
  readonly texte: string;
}

/** Résumé d'un e-mail dans la liste de Mailpit (champs utiles seulement). */
interface ResumeMailpit {
  readonly ID: string;
}

/** Un e-mail complet de Mailpit (champs utiles seulement). */
interface MessageMailpit {
  readonly From: { readonly Address: string };
  readonly To: { readonly Address: string }[];
  readonly Subject: string;
  readonly Text: string;
}

function api(chemin: string): string {
  const base = process.env.MAILPIT_API_TEST;
  if (base === undefined) {
    throw new Error('MAILPIT_API_TEST manquant : les tests doivent passer par vitest.config.ts.');
  }
  return `${base}/api/v1${chemin}`;
}

async function lireJson<T>(chemin: string): Promise<T> {
  const reponse = await fetch(api(chemin));
  if (!reponse.ok) {
    throw new Error(`Mailpit de test : ${chemin} a répondu ${reponse.status}.`);
  }
  return (await reponse.json()) as T;
}

/** Vide la boîte : appelé avant chaque test, avec la remise à zéro de la base. */
export async function viderBoite(): Promise<void> {
  const reponse = await fetch(api('/messages'), { method: 'DELETE' });
  if (!reponse.ok) {
    throw new Error(`Mailpit de test : impossible de vider la boîte (${reponse.status}).`);
  }
}

/** Les e-mails reçus depuis le dernier vidage, du plus ancien au plus récent. */
export async function courriersRecus(): Promise<CourrierRecu[]> {
  const liste = await lireJson<{ messages: ResumeMailpit[] }>('/messages');
  // Mailpit liste du plus récent au plus ancien.
  const ids = liste.messages.map((resume) => resume.ID).reverse();
  const courriers: CourrierRecu[] = [];
  for (const id of ids) {
    const message = await lireJson<MessageMailpit>(`/message/${id}`);
    courriers.push({
      destinataires: message.To.map((destinataire) => destinataire.Address),
      de: message.From.Address,
      sujet: message.Subject,
      texte: message.Text.replaceAll('\r\n', '\n').trimEnd(),
    });
  }
  return courriers;
}
