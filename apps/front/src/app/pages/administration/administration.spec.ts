/**
 * Tests de la page d'administration, partie lecture : la semaine du lundi au dimanche, les boutons de semaine,
 * les cartes avec leur statut, les inscrits d'un créneau, les échecs du back.
 * SPEC.md, « Sur les pages » (décisions du 14 décembre 2026). Horloge fixée au lundi 14 décembre 2026.
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { CreneauAffiche, ListeInscritsResultat, ListerCreneauxResultat } from '@creno/shared';
import { CLAIRE, SALLE_NAMUR, SORTIE_BEEZ } from '../../../donnees-de-test';
import { Session } from '../../services/session';
import { Administration } from './administration';

/** Adresse lue pour la semaine en cours, du lundi 14 au dimanche 20 décembre. */
const PREMIERE_SEMAINE = '/api/administration/creneaux?du=2026-12-14&au=2026-12-20';
const DEUXIEME_SEMAINE = '/api/administration/creneaux?du=2026-12-21&au=2026-12-27';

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

  /**
   * Ouvre la page pour le responsable, par défaut le lundi 14 décembre à 10 h.
   * La lecture de la première semaine reste en attente : chaque test y répond.
   */
  async function ouvrir(instant = '2026-12-14T10:00:00+01:00'): Promise<void> {
    vi.setSystemTime(new Date(instant));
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
      // Le message d'erreur est déjà dans la page, vide : un lecteur d'écran annoncera son remplissage.
      expect(page.querySelector('[role="alert"]')!.textContent).toBe('');

      back.expectOne(PREMIERE_SEMAINE).flush(semaine([SORTIE_BEEZ, SALLE_NAMUR]));
      await attendre();
      const titres = Array.from(page.querySelectorAll('app-carte-creneau h3')).map((titre) => titre.textContent);
      expect(titres).toEqual([SORTIE_BEEZ.titre, SALLE_NAMUR.titre]);
      expect(ligne(SALLE_NAMUR.titre).querySelector('.statut')!.textContent).toBe('Annulé');
      expect(ligne(SORTIE_BEEZ.titre).querySelector('.statut')!.textContent).toBe('Ouvert');
    });

    it('ouverte un mercredi : la semaine part quand même du lundi, et la page dit que les séances commencées n’y sont pas', async () => {
      await ouvrir('2026-12-16T10:00:00+01:00');
      expect(page.querySelector('.periode')!.textContent).toBe('Du lundi 14 décembre au dimanche 20 décembre');
      back.expectOne(PREMIERE_SEMAINE).flush(semaine([]));
      await attendre();
      expect(page.querySelector('.precision')!.textContent).toBe("Les séances déjà commencées n'apparaissent pas.");
    });

    it('« Semaine précédente » ne remonte jamais avant la semaine en cours', async () => {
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
      expect(page.querySelector('.precision')).toBeNull(); // une semaine à venir n'a aucune séance commencée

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
      // Une erreur remplace le chargement : les deux ne s'affichent jamais ensemble.
      expect(page.querySelector('[role="status"]')).toBeNull();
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
});
