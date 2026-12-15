/**
 * Tests du service d'API : chemins et corps envoyés, vérification des réponses avec les schémas partagés,
 * traduction des échecs en ErreurApi. Le back est simulé par l'outil de test d'Angular (HttpTestingController).
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Api, ErreurApi, TEXTE_REPONSE_INATTENDUE, TEXTE_SERVICE_INJOIGNABLE, texteDeLEchec } from './api';

const LEA = { nom: 'Léa Martin', profil: 'membre', niveau: 'intermediaire' } as const;

describe('Api', () => {
  let api: Api;
  let back: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(Api);
    back = TestBed.inject(HttpTestingController);
  });

  afterEach(() => back.verify());

  /** L'échec d'une promesse, pour l'examiner. */
  async function echecDe(promesse: Promise<unknown>): Promise<ErreurApi> {
    const echec = await promesse.then(
      () => undefined,
      (raison: unknown) => raison,
    );
    expect(echec).toBeInstanceOf(ErreurApi);
    return echec as ErreurApi;
  }

  it('connexion : envoie e-mail et mot de passe, rend ce que le back dit de la personne', async () => {
    const promesse = api.connexion({ email: 'lea@club.example', motDePasse: 'secret' });
    const requete = back.expectOne('/api/connexion');
    expect(requete.request.method).toBe('POST');
    expect(requete.request.body).toEqual({ email: 'lea@club.example', motDePasse: 'secret' });
    requete.flush(LEA);
    expect(await promesse).toEqual(LEA);
  });

  it('une erreur du back garde son statut, son code et son message', async () => {
    const promesse = api.connexion({ email: 'lea@club.example', motDePasse: 'faux' });
    back
      .expectOne('/api/connexion')
      .flush({ erreur: 'compte_bloque', message: 'Compte bloqué.' }, { status: 401, statusText: 'Unauthorized' });
    const echec = await echecDe(promesse);
    expect([echec.statut, echec.code, echec.message]).toEqual([401, 'compte_bloque', 'Compte bloqué.']);
  });

  it('un back injoignable donne un message générique, jamais le texte brut du relais', async () => {
    const promesse = api.connexion({ email: 'lea@club.example', motDePasse: 'secret' });
    back
      .expectOne('/api/connexion')
      .flush('<html>502 Bad Gateway</html>', { status: 502, statusText: 'Bad Gateway' });
    const echec = await echecDe(promesse);
    expect([echec.statut, echec.code, echec.message]).toEqual([502, 'service_injoignable', TEXTE_SERVICE_INJOIGNABLE]);
  });

  it('sans réponse du tout (réseau coupé), le statut vaut 0', async () => {
    const promesse = api.connexion({ email: 'lea@club.example', motDePasse: 'secret' });
    back.expectOne('/api/connexion').error(new ProgressEvent('error'));
    const echec = await echecDe(promesse);
    expect([echec.statut, echec.message]).toEqual([0, TEXTE_SERVICE_INJOIGNABLE]);
  });

  it('une réponse réussie hors format est refusée, même avec une seule clé en trop', async () => {
    const promesse = api.connexion({ email: 'lea@club.example', motDePasse: 'secret' });
    back.expectOne('/api/connexion').flush({ ...LEA, membreId: 7 });
    const echec = await echecDe(promesse);
    expect([echec.code, echec.message]).toEqual(['reponse_invalide', TEXTE_REPONSE_INATTENDUE]);
  });

  it('lireSession : rend la personne connectée', async () => {
    const promesse = api.lireSession();
    const requete = back.expectOne('/api/session');
    expect(requete.request.method).toBe('GET');
    requete.flush(LEA);
    expect(await promesse).toEqual(LEA);
  });

  it('lireSession : rend null quand personne n’est connecté (401)', async () => {
    const promesse = api.lireSession();
    back
      .expectOne('/api/session')
      .flush({ erreur: 'non_connecte', message: 'Connecte-toi pour continuer.' }, { status: 401, statusText: 'Unauthorized' });
    expect(await promesse).toBeNull();
  });

  it('lireSession : un back injoignable reste une erreur, pas une absence de session', async () => {
    const promesse = api.lireSession();
    back.expectOne('/api/session').flush('', { status: 503, statusText: 'Service Unavailable' });
    expect((await echecDe(promesse)).statut).toBe(503);
  });

  it('nouvelleConversation : envoie un POST sans corps et accepte la réponse vide (204)', async () => {
    const promesse = api.nouvelleConversation();
    const requete = back.expectOne('/api/conversation');
    expect([requete.request.method, requete.request.body]).toEqual(['POST', null]);
    requete.flush(null, { status: 204, statusText: 'No Content' });
    await expect(promesse).resolves.toBeUndefined();
  });

  it('envoyerMessage : envoie le seul texte du message, rend la réponse du bot vérifiée', async () => {
    const reponse = { texte: 'Salut !', creneaux: [], reservations: null, actionEnAttente: null };
    const promesse = api.envoyerMessage('Bonjour');
    const requete = back.expectOne('/api/chat');
    expect([requete.request.method, requete.request.body]).toEqual(['POST', { message: 'Bonjour' }]);
    requete.flush(reponse);
    expect(await promesse).toEqual(reponse);
  });

  it('envoyerMessage : une carte qui ne suit pas le format partagé fait refuser toute la réponse', async () => {
    const promesse = api.envoyerMessage('Bonjour');
    back.expectOne('/api/chat').flush({ texte: 'Salut !', creneaux: [{ titre: 'Sans le reste' }], reservations: null, actionEnAttente: null });
    expect((await echecDe(promesse)).code).toBe('reponse_invalide');
  });

  it('cliquer : envoie l’action et la décision, rend le résultat écrit par le code', async () => {
    const id = '0b6e4f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b';
    const promesse = api.cliquer({ actionId: id, decision: 'confirmer' });
    const requete = back.expectOne('/api/confirmation');
    expect([requete.request.method, requete.request.body]).toEqual(['POST', { actionId: id, decision: 'confirmer' }]);
    requete.flush({ resultat: 'effectue', texte: 'Réservé.' });
    expect(await promesse).toEqual({ resultat: 'effectue', texte: 'Réservé.' });
  });

  it('deconnexion : envoie un POST sans corps et accepte la réponse vide (204)', async () => {
    const promesse = api.deconnexion();
    const requete = back.expectOne('/api/deconnexion');
    expect(requete.request.method).toBe('POST');
    expect(requete.request.body).toBeNull();
    requete.flush(null, { status: 204, statusText: 'No Content' });
    await expect(promesse).resolves.toBeUndefined();
  });
});

describe('texteDeLEchec', () => {
  it('reprend le texte écrit par le back', () => {
    expect(texteDeLEchec(new ErreurApi(503, 'service_indisponible', 'Réessaie plus tard.'))).toBe('Réessaie plus tard.');
  });

  it('donne le message générique pour tout autre échec, sans montrer son texte technique', () => {
    expect(texteDeLEchec(new TypeError('fetch failed'))).toBe(TEXTE_SERVICE_INJOIGNABLE);
  });
});
