/**
 * Tests de la page d'administration : la semaine à partir d'aujourd'hui, les boutons de semaine, les cartes avec leur
 * statut, les inscrits d'un créneau, puis ajouter, modifier et annuler un créneau avec le bouton « Confirmer ».
 * SPEC.md, « Sur les pages » (décisions du 14 décembre 2026). Horloge fixée au lundi 14 décembre 2026.
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { ActionEnAttente, CreneauAffiche, LieuAffiche, ListeInscritsResultat, ListerCreneauxResultat } from '@creno/shared';
import { CLAIRE, SALLE_NAMUR, SORTIE_BEEZ } from '../../../donnees-de-test';
import { Session } from '../../services/session';
import { Administration, TEXTE_CHAMPS_INVALIDES } from './administration';

/** Adresse lue pour la semaine qui commence aujourd'hui, lundi 14 décembre. */
const PREMIERE_SEMAINE = '/api/administration/creneaux?du=2026-12-14&au=2026-12-20';
const DEUXIEME_SEMAINE = '/api/administration/creneaux?du=2026-12-21&au=2026-12-27';

/** Les lieux rendus par le back au formulaire. */
const LIEUX: LieuAffiche[] = [{ id: 4, site: 'Namur', espace: 'salle', exterieur: false }];

/** Une proposition d'annulation, telle que le back la rend. */
const PROPOSITION_ANNULATION: ActionEnAttente = {
  id: '7d1e2f3a-4b5c-4d6e-8f70-81920a1b2c3d',
  resume: 'Annuler « Sortie aux Rochers de Beez », samedi 12 décembre 2026, de 10:00 à 16:00.',
  avertissements: ['Personne n’est inscrit.'],
  expireA: '2026-12-14T10:10:00+01:00',
};

/** Réponse du back pour une semaine. */
function semaine(creneaux: CreneauAffiche[]): ListerCreneauxResultat {
  return { debut: '2026-12-14T10:00:00+01:00', fin: '2026-12-20T23:59:59+01:00', creneaux };
}

/** Réponse du back pour les inscrits de la sortie de Beez. */
function inscritsDeBeez(inscrits: ListeInscritsResultat['inscrits']): ListeInscritsResultat {
  const { id, titre, debut, fin, statut } = SORTIE_BEEZ;
  return { creneau: { id, titre, debut, fin, statut }, inscrits };
}

describe('Page d’administration', () => {
  let fixture: ComponentFixture<Administration>;
  let page: HTMLElement;
  let back: HttpTestingController;
  let navigation: ReturnType<typeof vi.spyOn>;

  /** Ouvre la page pour le responsable. La lecture de la première semaine reste en attente : chaque test y répond. */
  async function ouvrir(): Promise<void> {
    vi.setSystemTime(new Date('2026-12-14T10:00:00+01:00'));
    TestBed.configureTestingModule({
      imports: [Administration],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    back = TestBed.inject(HttpTestingController);
    navigation = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    TestBed.inject(Session).ouvrir(CLAIRE);
    fixture = TestBed.createComponent(Administration);
    page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  /** Ouvre la page, et le back répond pour la première semaine. */
  async function ouvrirAvec(creneaux: CreneauAffiche[]): Promise<void> {
    await ouvrir();
    back.expectOne(PREMIERE_SEMAINE).flush(semaine(creneaux));
    await attendre();
  }

  /** Laisse la réponse simulée se propager de promesse en promesse, puis Angular met l'affichage à jour. */
  async function attendre(): Promise<void> {
    await new Promise((fin) => setTimeout(fin));
    await fixture.whenStable();
  }

  /** Le bouton qui porte ce texte, dans la page ou dans un morceau de la page. */
  function bouton(texte: string, dans: Element = page): HTMLButtonElement {
    const trouve = Array.from(dans.querySelectorAll('button')).find((b) => b.textContent?.trim() === texte);
    if (trouve === undefined) {
      throw new Error(`Aucun bouton « ${texte} »`);
    }
    return trouve;
  }

  /** L'élément de liste d'un créneau, d'après son titre. */
  function ligne(titre: string): HTMLElement {
    const trouvee = Array.from(page.querySelectorAll<HTMLElement>('.creneaux > li')).find(
      (li) => li.querySelector('h3')?.textContent === titre,
    );
    if (trouvee === undefined) {
      throw new Error(`Aucun créneau « ${titre} »`);
    }
    return trouvee;
  }

  afterEach(() => {
    // L'horloge d'abord : si la vérification échoue, le test suivant ne doit pas hériter de l'heure fixée.
    vi.useRealTimers();
    back.verify();
  });

  describe('créneaux de la semaine', () => {
    it('à l’ouverture : la semaine qui commence aujourd’hui, une carte par créneau, statut visible', async () => {
      await ouvrir();
      expect(page.querySelector('h1')!.textContent).toBe('Administration');
      expect(page.querySelector('.periode')!.textContent).toBe('Du lundi 14 décembre au dimanche 20 décembre');
      expect(page.querySelector('[role="status"]')!.textContent).toContain('Chargement des créneaux');

      back.expectOne(PREMIERE_SEMAINE).flush(semaine([SORTIE_BEEZ, SALLE_NAMUR]));
      await attendre();
      const titres = Array.from(page.querySelectorAll('app-carte-creneau h3')).map((titre) => titre.textContent);
      expect(titres).toEqual([SORTIE_BEEZ.titre, SALLE_NAMUR.titre]);
      expect(ligne(SALLE_NAMUR.titre).querySelector('.statut')!.textContent).toBe('Annulé');
      expect(ligne(SORTIE_BEEZ.titre).querySelector('.statut')!.textContent).toBe('Ouvert');
    });

    it('« Semaine précédente » ne remonte jamais avant aujourd’hui', async () => {
      await ouvrirAvec([]);
      expect(bouton('Semaine précédente').disabled).toBe(true);
    });

    it('« Semaine suivante », puis « Semaine précédente » : les 7 jours suivants, puis retour', async () => {
      await ouvrirAvec([SORTIE_BEEZ]);
      bouton('Semaine suivante').click();
      await fixture.whenStable();
      expect(page.querySelector('.periode')!.textContent).toBe('Du lundi 21 décembre au dimanche 27 décembre');
      // Pendant la lecture, les deux boutons attendent : une réponse lente n'en écrase pas une autre.
      expect(bouton('Semaine suivante').disabled).toBe(true);
      expect(bouton('Semaine précédente').disabled).toBe(true);
      back.expectOne(DEUXIEME_SEMAINE).flush(semaine([]));
      await attendre();
      expect(page.querySelector('.vide')!.textContent).toBe('Aucun créneau cette semaine.');

      bouton('Semaine précédente').click();
      back.expectOne(PREMIERE_SEMAINE).flush(semaine([SORTIE_BEEZ]));
      await attendre();
      expect(page.querySelector('.periode')!.textContent).toBe('Du lundi 14 décembre au dimanche 20 décembre');
      expect(page.querySelectorAll('app-carte-creneau')).toHaveLength(1);
    });

    it('serveur d’outils en panne (503) : le texte du back s’affiche, sans carte', async () => {
      await ouvrir();
      back
        .expectOne(PREMIERE_SEMAINE)
        .flush(
          { erreur: 'service_indisponible', message: 'Ces informations ne peuvent pas être affichées pour le moment.' },
          { status: 503, statusText: 'Service Unavailable' },
        );
      await attendre();
      expect(page.querySelector('[role="alert"]')!.textContent).toBe('Ces informations ne peuvent pas être affichées pour le moment.');
      expect(page.querySelector('app-carte-creneau')).toBeNull();
      expect(bouton('Semaine suivante').disabled).toBe(false);
    });

    it('session finie (401) : retour à la connexion', async () => {
      await ouvrir();
      back
        .expectOne(PREMIERE_SEMAINE)
        .flush({ erreur: 'non_connecte', message: 'Connecte-toi pour continuer.' }, { status: 401, statusText: 'Unauthorized' });
      await attendre();
      expect(navigation).toHaveBeenCalledWith('/connexion');
    });
  });

  describe('inscrits d’un créneau', () => {
    it('« Voir les inscrits » : nom et niveau de chacun, sans numéro ; un second clic referme la liste', async () => {
      await ouvrirAvec([SORTIE_BEEZ, SALLE_NAMUR]);
      const beez = ligne(SORTIE_BEEZ.titre);
      bouton('Voir les inscrits', beez).click();
      await fixture.whenStable();
      expect(beez.querySelector('.inscrits [role="status"]')!.textContent).toContain('Chargement des inscrits');

      back.expectOne(`/api/administration/creneaux/${SORTIE_BEEZ.id}/inscrits`).flush(
        inscritsDeBeez([
          { id: 41, nom: 'Zoé Lambert', niveau: 'professionnel' },
          { id: 42, nom: 'Claire Dumont', niveau: null },
        ]),
      );
      await attendre();
      const lignes = Array.from(beez.querySelectorAll('.inscrits li')).map((li) => li.textContent);
      expect(lignes).toEqual(['Zoé Lambert — Professionnel', 'Claire Dumont — Responsable']);
      expect(bouton('Masquer les inscrits', beez).getAttribute('aria-expanded')).toBe('true');
      expect(ligne(SALLE_NAMUR.titre).querySelector('.inscrits')).toBeNull();

      bouton('Masquer les inscrits', beez).click();
      await fixture.whenStable();
      expect(beez.querySelector('.inscrits')).toBeNull();
      expect(bouton('Voir les inscrits', beez).getAttribute('aria-expanded')).toBe('false');
    });

    it('aucun inscrit : une phrase', async () => {
      await ouvrirAvec([SORTIE_BEEZ]);
      bouton('Voir les inscrits').click();
      back.expectOne(`/api/administration/creneaux/${SORTIE_BEEZ.id}/inscrits`).flush(inscritsDeBeez([]));
      await attendre();
      expect(page.querySelector('.inscrits')!.textContent?.trim()).toBe('Aucun inscrit.');
    });

    it('refus du back : son texte, sous la carte', async () => {
      await ouvrirAvec([SORTIE_BEEZ]);
      bouton('Voir les inscrits').click();
      back
        .expectOne(`/api/administration/creneaux/${SORTIE_BEEZ.id}/inscrits`)
        .flush({ erreur: 'demande_refusee', message: 'Ce créneau n’existe pas.' }, { status: 422, statusText: 'Unprocessable Entity' });
      await attendre();
      expect(page.querySelector('.inscrits [role="alert"]')!.textContent).toBe('Ce créneau n’existe pas.');
    });

    it('un seul créneau ouvert à la fois ; changer de semaine referme la liste', async () => {
      await ouvrirAvec([SORTIE_BEEZ, SALLE_NAMUR]);
      bouton('Voir les inscrits', ligne(SORTIE_BEEZ.titre)).click();
      back.expectOne(`/api/administration/creneaux/${SORTIE_BEEZ.id}/inscrits`).flush(inscritsDeBeez([]));
      await attendre();

      bouton('Voir les inscrits', ligne(SALLE_NAMUR.titre)).click();
      back.expectOne(`/api/administration/creneaux/${SALLE_NAMUR.id}/inscrits`).flush(inscritsDeBeez([]));
      await attendre();
      expect(ligne(SORTIE_BEEZ.titre).querySelector('.inscrits')).toBeNull();
      expect(ligne(SALLE_NAMUR.titre).querySelector('.inscrits')).not.toBeNull();

      bouton('Semaine suivante').click();
      back.expectOne(DEUXIEME_SEMAINE).flush(semaine([SALLE_NAMUR]));
      await attendre();
      expect(page.querySelector('.inscrits')).toBeNull();
    });

    it('une réponse arrivée après la fermeture de la liste ne la rouvre pas', async () => {
      await ouvrirAvec([SORTIE_BEEZ]);
      bouton('Voir les inscrits').click();
      await fixture.whenStable();
      const requete = back.expectOne(`/api/administration/creneaux/${SORTIE_BEEZ.id}/inscrits`);
      bouton('Masquer les inscrits').click();
      requete.flush(inscritsDeBeez([{ id: 41, nom: 'Zoé Lambert', niveau: 'professionnel' }]));
      await attendre();
      expect(page.querySelector('.inscrits')).toBeNull();
    });
  });

  describe('ajouter, modifier et annuler un créneau', () => {
    /** Donne une valeur à un champ du formulaire, d'après son nom de paramètre. */
    function remplir(nom: string, valeur: string): void {
      const champ = page.querySelector<HTMLInputElement | HTMLSelectElement>(`.zone-action [name="${nom}"]`);
      if (champ === null) {
        throw new Error(`Aucun champ « ${nom} »`);
      }
      champ.value = valeur;
    }

    /** Remplit tout le formulaire d'ajout : lundi 21 décembre, 18:00 à 20:00, Namur, 6 places. Seul le titre varie. */
    function remplirAjout(titre: string): void {
      remplir('titre', titre);
      remplir('type', 'cours');
      remplir('lieuId', '4');
      remplir('jour', '2026-12-21');
      remplir('heureDebut', '18:00');
      remplir('heureFin', '20:00');
      remplir('niveauRequis', 'debutant');
      remplir('nombrePlaces', '6');
    }

    /** Ouvre le formulaire par ce bouton ; le back rend les lieux la première fois. */
    async function ouvrirFormulaire(declencheur: HTMLButtonElement): Promise<void> {
      declencheur.click();
      back.expectOne('/api/administration/lieux').flush({ lieux: LIEUX });
      await attendre();
    }

    function zone(): HTMLElement {
      return page.querySelector<HTMLElement>('.zone-action')!;
    }

    it('ajout : formulaire en haut de la page, proposition vérifiée par le back, écrit seulement au clic', async () => {
      await ouvrirAvec([SORTIE_BEEZ]);
      await ouvrirFormulaire(bouton('Ajouter un créneau'));
      expect(zone().querySelector('h2')!.textContent).toBe('Ajouter un créneau');
      expect(document.activeElement).toBe(zone()); // la page amène la personne au formulaire

      remplirAjout('Cours du soir');
      zone().querySelector('form')!.requestSubmit();
      const proposition = back.expectOne('/api/administration/creneaux/ajout');
      expect(proposition.request.method).toBe('POST');
      expect(proposition.request.body).toEqual({
        titre: 'Cours du soir',
        type: 'cours',
        lieuId: 4,
        jour: '2026-12-21',
        heureDebut: '18:00',
        heureFin: '20:00',
        niveauRequis: 'debutant',
        nombrePlaces: 6,
      });
      proposition.flush({ ...PROPOSITION_ANNULATION, resume: 'Ajouter « Cours du soir »…', avertissements: [] });
      await attendre();
      expect(zone().querySelector('form')).toBeNull();
      expect(zone().querySelector('.resume')!.textContent).toBe('Ajouter « Cours du soir »…');

      bouton('Confirmer', zone()).click();
      const clic = back.expectOne('/api/confirmation');
      expect(clic.request.body).toEqual({ actionId: PROPOSITION_ANNULATION.id, decision: 'confirmer' });
      clic.flush({ resultat: 'effectue', texte: 'Ajouté : « Cours du soir ».' });
      await attendre();
      expect(zone().querySelector('.resultat')!.textContent).toBe('Ajouté : « Cours du soir ».');
      expect(zone().querySelector('app-boutons-confirmation')).toBeNull();
      // Une écriture faite : la semaine est relue.
      back.expectOne(PREMIERE_SEMAINE).flush(semaine([SORTIE_BEEZ]));
      await attendre();
    });

    it('modification : le créneau rappelé, seuls les champs remplis envoyés ; un refus garde le formulaire', async () => {
      await ouvrirAvec([SORTIE_BEEZ]);
      await ouvrirFormulaire(bouton('Modifier', ligne(SORTIE_BEEZ.titre)));
      expect(zone().querySelector('h2')!.textContent).toBe('Modifier « Sortie aux Rochers de Beez »');

      remplir('nombrePlaces', '12');
      zone().querySelector('form')!.requestSubmit();
      const proposition = back.expectOne('/api/administration/creneaux/modification');
      expect(proposition.request.body).toEqual({ creneauId: SORTIE_BEEZ.id, nombrePlaces: 12 });
      proposition.flush(
        { erreur: 'demande_refusee', message: 'Il y a déjà 14 réservations actives : 14 places au moins.' },
        { status: 422, statusText: 'Unprocessable Entity' },
      );
      await attendre();
      expect(zone().querySelector('[role="alert"]')!.textContent).toBe('Il y a déjà 14 réservations actives : 14 places au moins.');
      expect(zone().querySelector<HTMLInputElement>('[name="nombrePlaces"]')!.value).toBe('12');
    });

    it('titre fait d’espaces : le navigateur l’accepte, le schéma partagé le refuse, rien n’est envoyé', async () => {
      await ouvrirAvec([SORTIE_BEEZ]);
      await ouvrirFormulaire(bouton('Ajouter un créneau'));
      remplirAjout('   ');
      zone().querySelector('form')!.requestSubmit();
      await attendre();
      back.expectNone('/api/administration/creneaux/ajout');
      expect(zone().querySelector('[role="alert"]')!.textContent).toBe(TEXTE_CHAMPS_INVALIDES);
    });

    it('annulation : proposée sans formulaire ; « Annuler » sur la proposition n’écrit rien et ne relit pas la semaine', async () => {
      await ouvrirAvec([SORTIE_BEEZ]);
      bouton('Annuler ce créneau', ligne(SORTIE_BEEZ.titre)).click();
      const proposition = back.expectOne('/api/administration/creneaux/annulation');
      expect(proposition.request.body).toEqual({ creneauId: SORTIE_BEEZ.id });
      proposition.flush(PROPOSITION_ANNULATION);
      await attendre();
      expect(zone().querySelector('.resume')!.textContent).toBe(PROPOSITION_ANNULATION.resume);
      expect(zone().querySelector('.avertissements')!.textContent).toContain('Personne n’est inscrit.');
      expect(document.activeElement).toBe(zone());

      bouton('Annuler', zone()).click();
      const clic = back.expectOne('/api/confirmation');
      expect(clic.request.body).toEqual({ actionId: PROPOSITION_ANNULATION.id, decision: 'annuler' });
      clic.flush({ resultat: 'abandonne', texte: 'C’est noté : rien n’a été fait.' });
      await attendre();
      expect(zone().querySelector('.resultat')!.textContent).toBe('C’est noté : rien n’a été fait.');
    });

    it('clic refusé par le back : son texte, mis en avant', async () => {
      await ouvrirAvec([SORTIE_BEEZ]);
      bouton('Annuler ce créneau').click();
      back.expectOne('/api/administration/creneaux/annulation').flush(PROPOSITION_ANNULATION);
      await attendre();
      bouton('Confirmer', zone()).click();
      back.expectOne('/api/confirmation').flush({ resultat: 'refuse', texte: 'Ce créneau est déjà annulé. Rien n’a été annulé.' });
      await attendre();
      expect(zone().querySelector('.resultat.refus')!.textContent).toBe('Ce créneau est déjà annulé. Rien n’a été annulé.');
    });

    it('serveur d’outils en panne au clic (503) : la proposition reste, un nouveau clic la retente', async () => {
      await ouvrirAvec([SORTIE_BEEZ]);
      bouton('Annuler ce créneau').click();
      back.expectOne('/api/administration/creneaux/annulation').flush(PROPOSITION_ANNULATION);
      await attendre();
      bouton('Confirmer', zone()).click();
      back
        .expectOne('/api/confirmation')
        .flush({ erreur: 'service_indisponible', message: 'Le service ne répond pas.' }, { status: 503, statusText: 'Service Unavailable' });
      await attendre();
      expect(zone().querySelector('[role="alert"]')!.textContent).toBe('Le service ne répond pas.');
      expect(bouton('Confirmer', zone()).disabled).toBe(false);
    });

    it('pas de « Modifier » ni d’« Annuler ce créneau » sur un créneau annulé', async () => {
      await ouvrirAvec([SORTIE_BEEZ, SALLE_NAMUR]);
      const annule = ligne(SALLE_NAMUR.titre);
      expect(Array.from(annule.querySelectorAll('button')).map((b) => b.textContent?.trim())).toEqual(['Voir les inscrits']);
    });

    it('les lieux ne sont lus qu’une fois ; « Fermer » referme le formulaire', async () => {
      await ouvrirAvec([SORTIE_BEEZ]);
      await ouvrirFormulaire(bouton('Ajouter un créneau'));
      bouton('Fermer', zone()).click();
      await fixture.whenStable();
      expect(page.querySelector('.zone-action')).toBeNull();

      bouton('Modifier', ligne(SORTIE_BEEZ.titre)).click();
      await attendre();
      back.expectNone('/api/administration/lieux');
      expect(zone().querySelector('h2')!.textContent).toBe('Modifier « Sortie aux Rochers de Beez »');
    });
  });
});
