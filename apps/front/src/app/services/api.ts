/**
 * Appels à l'API du back. Le front ne parle qu'au back (SPEC.md, « Architecture ») : jamais au modèle,
 * jamais au serveur d'outils. Chaque réponse est vérifiée avec les schémas partagés de @creno/shared,
 * et chaque échec devient une ErreurApi, dont le message s'affiche tel quel.
 */
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  actionEnAttenteSchema,
  chatReponseSchema,
  confirmationReponseSchema,
  erreurReponseSchema,
  listeInscritsResultatSchema,
  listerCreneauxResultatSchema,
  listerLieuxResultatSchema,
  monEspaceReponseSchema,
  sessionInfoSchema,
  type ActionEnAttente,
  type AjouterCreneauParametres,
  type AnnulerCreneauParametres,
  type ChatDemande,
  type ChatReponse,
  type ConfirmationDemande,
  type ConfirmationReponse,
  type ConnexionDemande,
  type ListeInscritsResultat,
  type ListerCreneauxResultat,
  type ListerLieuxResultat,
  type ModifierCreneauParametres,
  type MonEspaceReponse,
  type SessionInfo,
} from '@creno/shared';
import { firstValueFrom } from 'rxjs';
import type * as z from 'zod';

/** Message quand le back ne répond pas, ou pas dans la forme commune des erreurs (par exemple un relais en panne). */
export const TEXTE_SERVICE_INJOIGNABLE = 'Le service ne répond pas. Réessaie dans un instant.';

/** Message quand une réponse réussie du back ne suit pas le format attendu. */
export const TEXTE_REPONSE_INATTENDUE = 'Réponse inattendue du service. Réessaie dans un instant.';

/**
 * Échec d'un appel à l'API.
 * - `statut` : le code HTTP, ou 0 quand aucune réponse n'est arrivée ;
 * - `code` : le code stable du back (par exemple `non_connecte`), que le front peut tester ;
 * - `message` : le texte écrit par le back pour la personne.
 */
export class ErreurApi extends Error {
  constructor(
    readonly statut: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ErreurApi';
  }
}

/** Les appels à l'API, un par route du back. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  /**
   * Se connecter par e-mail et mot de passe.
   * Le back pose le cookie de session, que les scripts de la page ne peuvent pas lire ;
   * le front reçoit seulement le nom, le profil et le niveau.
   */
  async connexion(demande: ConnexionDemande): Promise<SessionInfo> {
    return lire(sessionInfoSchema, await this.appeler('POST', '/api/connexion', demande));
  }

  /**
   * Qui est connecté, d'après le cookie de session. Sert après un rechargement de la page,
   * quand le front a tout oublié. Rend `null` si personne n'est connecté (réponse 401).
   */
  async lireSession(): Promise<SessionInfo | null> {
    try {
      return lire(sessionInfoSchema, await this.appeler('GET', '/api/session'));
    } catch (echec) {
      if (echec instanceof ErreurApi && echec.statut === 401) {
        return null;
      }
      throw echec;
    }
  }

  /** Se déconnecter : le back ferme la session et efface le cookie. */
  async deconnexion(): Promise<void> {
    await this.appeler('POST', '/api/deconnexion');
  }

  /**
   * Commence une nouvelle conversation : le bot oublie la précédente, et la proposition qui y attendait
   * un clic devient caduque. Le front l'appelle aussi à l'ouverture de la page du chat : ce qui est affiché
   * correspond ainsi toujours à ce que le bot sait (SPEC.md, « Gestion des erreurs et limites d'exécution »).
   */
  async nouvelleConversation(): Promise<void> {
    await this.appeler('POST', '/api/conversation');
  }

  /**
   * Envoie un message au bot. La réponse contient son texte, les cartes des créneaux trouvés,
   * telles que le serveur d'outils les a calculées, et la proposition à confirmer s'il y en a une.
   * L'attente peut durer jusqu'à 95 secondes si Claude est lent à répondre.
   */
  async envoyerMessage(message: string): Promise<ChatReponse> {
    const demande: ChatDemande = { message };
    return lire(chatReponseSchema, await this.appeler('POST', '/api/chat', demande));
  }

  /**
   * Clic sur « Confirmer » ou « Annuler ». Seul ce clic peut déclencher une écriture :
   * un « oui » tapé dans le chat ne passe pas par ici (SPEC.md, « Validation humaine »).
   */
  async cliquer(demande: ConfirmationDemande): Promise<ConfirmationReponse> {
    return lire(confirmationReponseSchema, await this.appeler('POST', '/api/confirmation', demande));
  }

  /**
   * Les réservations de la personne connectée dont la séance n'est pas terminée, pour la page « Mes réservations ».
   * Lecture seule : rien n'est envoyé, la personne vient du cookie de session (SPEC.md, « Sur les pages »).
   */
  async monEspace(): Promise<MonEspaceReponse> {
    return lire(monEspaceReponseSchema, await this.appeler('GET', '/api/mon-espace'));
  }

  /**
   * Les créneaux d'une période, annulés compris, avec leur statut, pour la page d'administration.
   * Réservé au responsable : le back refuse un membre (403). Les jours sont au format AAAA-MM-JJ, dernier jour compris.
   */
  async creneauxAdministration(du: string, au: string): Promise<ListerCreneauxResultat> {
    const requete = new URLSearchParams({ du, au });
    return lire(listerCreneauxResultatSchema, await this.appeler('GET', `/api/administration/creneaux?${requete}`));
  }

  /** Les inscrits d'un créneau, pour la page d'administration. Réservé au responsable. */
  async inscrits(creneauId: number): Promise<ListeInscritsResultat> {
    return lire(listeInscritsResultatSchema, await this.appeler('GET', `/api/administration/creneaux/${creneauId}/inscrits`));
  }

  /** Les lieux, pour le formulaire d'un créneau sur la page d'administration. Réservé au responsable. */
  async lieux(): Promise<ListerLieuxResultat> {
    return lire(listerLieuxResultatSchema, await this.appeler('GET', '/api/administration/lieux'));
  }

  /**
   * Propose d'ajouter un créneau, depuis la page d'administration. Rien n'est écrit : le back fait vérifier
   * l'ajout à blanc, puis rend la proposition à confirmer par `cliquer` (SPEC.md, « Sur les pages »).
   */
  async proposerAjout(parametres: AjouterCreneauParametres): Promise<ActionEnAttente> {
    return lire(actionEnAttenteSchema, await this.appeler('POST', '/api/administration/creneaux/ajout', parametres));
  }

  /** Propose de modifier un créneau : seuls les champs donnés changent. Rien n'est écrit avant le clic. */
  async proposerModification(parametres: ModifierCreneauParametres): Promise<ActionEnAttente> {
    return lire(actionEnAttenteSchema, await this.appeler('POST', '/api/administration/creneaux/modification', parametres));
  }

  /** Propose d'annuler un créneau. Rien n'est écrit avant le clic. */
  async proposerAnnulation(parametres: AnnulerCreneauParametres): Promise<ActionEnAttente> {
    return lire(actionEnAttenteSchema, await this.appeler('POST', '/api/administration/creneaux/annulation', parametres));
  }

  /** Envoie la requête et rend le corps de la réponse, encore non vérifié. Tout échec devient une ErreurApi. */
  private async appeler(methode: 'GET' | 'POST', chemin: string, corps?: unknown): Promise<unknown> {
    try {
      return await firstValueFrom(this.http.request(methode, chemin, { body: corps }));
    } catch (echec) {
      throw versErreurApi(echec);
    }
  }
}

/** Vérifie une réponse réussie avec son schéma partagé. Une clé en trop ou un type faux la fait refuser. */
function lire<T>(schema: z.ZodType<T>, valeur: unknown): T {
  const lu = schema.safeParse(valeur);
  if (!lu.success) {
    throw new ErreurApi(0, 'reponse_invalide', TEXTE_REPONSE_INATTENDUE);
  }
  return lu.data;
}

/**
 * Traduit un échec du client HTTP d'Angular. Une erreur du back a toujours la forme { erreur, message } :
 * son message est repris. Tout le reste (back arrêté, relais en panne, page d'erreur HTML) reçoit un message générique.
 */
function versErreurApi(echec: unknown): ErreurApi {
  if (!(echec instanceof HttpErrorResponse)) {
    return new ErreurApi(0, 'service_injoignable', TEXTE_SERVICE_INJOIGNABLE);
  }
  const corps = erreurReponseSchema.safeParse(echec.error);
  if (corps.success) {
    return new ErreurApi(echec.status, corps.data.erreur, corps.data.message);
  }
  return new ErreurApi(echec.status, 'service_injoignable', TEXTE_SERVICE_INJOIGNABLE);
}
