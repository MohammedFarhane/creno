/**
 * Tests de la page « Coûts » : le coût du jour face au plafond, le tableau jour par jour et son total, les boutons
 * de semaine (du lundi au dimanche) vers le passé, les échecs du back. SPEC.md, « Sur les pages » (décisions du
 * 15 décembre 2026). Horloge fixée au mardi 15 décembre 2026.
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { ConsommationDuJour, CoutsReponse } from '@creno/shared';
import { CLAIRE } from '../../../donnees-de-test';
import { Session } from '../../services/session';
import { Couts } from './couts';

/** Adresses lues pour la semaine en cours (du lundi 14 au dimanche 20 décembre), puis pour celle d'avant. */
const CETTE_SEMAINE = '/api/administration/couts?du=2026-12-14&au=2026-12-20';
const SEMAINE_D_AVANT = '/api/administration/couts?du=2026-12-07&au=2026-12-13';

/** Un jour sans appel. */
function jourVide(jour: string): ConsommationDuJour {
  return { jour, appels: 0, tokensEntree: 0, tokensSortie: 0, coutDollars: 0 };
}

/** Réponse du back pour la semaine du 14 au 20 décembre : deux jours avec des appels ; les autres, à venir compris, à zéro. */
const REPONSE: CoutsReponse = {
  jours: [
    { jour: '2026-12-14', appels: 31, tokensEntree: 156227, tokensSortie: 7649, coutDollars: 0.019451 },
    { jour: '2026-12-15', appels: 4, tokensEntree: 20000, tokensSortie: 800, coutDollars: 0.0024 },
    jourVide('2026-12-16'),
    jourVide('2026-12-17'),
    jourVide('2026-12-18'),
    jourVide('2026-12-19'),
    jourVide('2026-12-20'),
  ],
  total: { appels: 35, tokensEntree: 176227, tokensSortie: 8449, coutDollars: 0.021851 },
  aujourdhui: { coutMembresDollars: 0.0018, plafondDollars: 2 },
};

/** L'espace fine insécable que le français de Belgique met entre les milliers : « 156 227 ». */
const ESPACE = ' ';

describe('Page « Coûts »', () => {
  let fixture: ComponentFixture<Couts>;
  let page: HTMLElement;
  let back: HttpTestingController;
  let navigation: ReturnType<typeof vi.spyOn>;

  /**
   * Ouvre la page pour le responsable, par défaut le mardi 15 décembre à 10 h.
   * La lecture de la semaine reste en attente : chaque test y répond.
   */
  async function ouvrir(instant = '2026-12-15T10:00:00+01:00'): Promise<void> {
    vi.setSystemTime(new Date(instant));
    TestBed.configureTestingModule({
      imports: [Couts],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    back = TestBed.inject(HttpTestingController);
    navigation = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    TestBed.inject(Session).ouvrir(CLAIRE);
    fixture = TestBed.createComponent(Couts);
    page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  /** Laisse la réponse simulée se propager de promesse en promesse, puis Angular met l'affichage à jour. */
  async function attendre(): Promise<void> {
    await new Promise((fin) => setTimeout(fin));
    await fixture.whenStable();
  }

  /** Le bouton qui porte ce texte. */
  function bouton(texte: string): HTMLButtonElement {
    const trouve = Array.from(page.querySelectorAll('button')).find((b) => b.textContent?.trim() === texte);
    if (trouve === undefined) {
      throw new Error(`Aucun bouton « ${texte} »`);
    }
    return trouve;
  }

  /** Les textes des cases d'une ligne du tableau. */
  function cases(ligne: Element): string[] {
    return Array.from(ligne.querySelectorAll('th, td')).map((cellule) => cellule.textContent?.trim() ?? '');
  }

  afterEach(() => {
    // L'horloge d'abord : si la vérification échoue, le test suivant ne doit pas hériter de l'heure fixée.
    vi.useRealTimers();
    back.verify();
  });

  it('à l’ouverture : la semaine en cours, du lundi au dimanche, puis le coût du jour face au plafond', async () => {
    await ouvrir();
    expect(page.querySelector('h1')!.textContent).toBe('Coûts du bot');
    expect(page.querySelector('.periode')!.textContent).toBe('Du lundi 14 décembre au dimanche 20 décembre');
    expect(page.querySelector('[role="status"]')!.textContent).toContain('Chargement des coûts');
    // Le message d'erreur est déjà dans la page, vide : un lecteur d'écran annoncera son remplissage.
    expect(page.querySelector('[role="alert"]')!.textContent).toBe('');

    back.expectOne(CETTE_SEMAINE).flush(REPONSE);
    await attendre();
    expect(page.querySelector('.plafond')!.textContent?.replace(/\s+/g, ' ').trim()).toBe('Aujourd\'hui : 0,0018 $ sur 2,00 $');
    expect(page.querySelector('.precision')!.textContent).toContain('seulement les conversations des membres');
  });

  it('une ligne par jour, jours sans appel compris, puis la ligne du total', async () => {
    await ouvrir();
    back.expectOne(CETTE_SEMAINE).flush(REPONSE);
    await attendre();
    const lignes = page.querySelectorAll('tbody tr');
    expect(lignes).toHaveLength(7);
    expect(cases(lignes[0]!)).toEqual(['lundi 14 décembre', '31', `156${ESPACE}227`, `7${ESPACE}649`, '0,0195 $']);
    expect(cases(lignes[2]!)).toEqual(['mercredi 16 décembre', '0', '0', '0', '0,00 $']);
    expect(cases(page.querySelector('tfoot tr')!)).toEqual(['Total', '35', `176${ESPACE}227`, `8${ESPACE}449`, '0,0219 $']);
  });

  it('ouverte un dimanche : c’est encore la semaine qui a commencé le lundi d’avant', async () => {
    await ouvrir('2026-12-20T18:00:00+01:00');
    expect(page.querySelector('.periode')!.textContent).toBe('Du lundi 14 décembre au dimanche 20 décembre');
    back.expectOne(CETTE_SEMAINE).flush(REPONSE);
    await attendre();
  });

  it('« Semaine suivante » est désactivé sur la semaine en cours : la page ne va jamais au-delà', async () => {
    await ouvrir();
    back.expectOne(CETTE_SEMAINE).flush(REPONSE);
    await attendre();
    expect(bouton('Semaine suivante').disabled).toBe(true);
    expect(bouton('Semaine précédente').disabled).toBe(false);
  });

  it('« Semaine précédente », puis « Semaine suivante » : les 7 jours d’avant, puis retour', async () => {
    await ouvrir();
    back.expectOne(CETTE_SEMAINE).flush(REPONSE);
    await attendre();

    bouton('Semaine précédente').click();
    await fixture.whenStable();
    expect(page.querySelector('.periode')!.textContent).toBe('Du lundi 7 décembre au dimanche 13 décembre');
    // Pendant la lecture, les deux boutons attendent : une réponse lente n'en écrase pas une autre.
    expect(bouton('Semaine précédente').disabled).toBe(true);
    expect(bouton('Semaine suivante').disabled).toBe(true);
    back.expectOne(SEMAINE_D_AVANT).flush(REPONSE);
    await attendre();
    expect(bouton('Semaine suivante').disabled).toBe(false);

    bouton('Semaine suivante').click();
    back.expectOne(CETTE_SEMAINE).flush(REPONSE);
    await attendre();
    expect(page.querySelector('.periode')!.textContent).toBe('Du lundi 14 décembre au dimanche 20 décembre');
  });

  it('échec du back : son texte s’affiche, sans tableau ni plafond', async () => {
    await ouvrir();
    back
      .expectOne(CETTE_SEMAINE)
      .flush(
        { erreur: 'erreur_interne', message: 'Une erreur est survenue. Réessaie dans un instant.' },
        { status: 500, statusText: 'Internal Server Error' },
      );
    await attendre();
    expect(page.querySelector('[role="alert"]')!.textContent).toBe('Une erreur est survenue. Réessaie dans un instant.');
    expect(page.querySelector('table')).toBeNull();
    expect(page.querySelector('.plafond')).toBeNull();
    // Une erreur remplace le chargement : les deux ne s'affichent jamais ensemble.
    expect(page.querySelector('[role="status"]')).toBeNull();
    expect(bouton('Semaine précédente').disabled).toBe(false);
  });

  it('session finie (401) : retour à la connexion', async () => {
    await ouvrir();
    back
      .expectOne(CETTE_SEMAINE)
      .flush({ erreur: 'non_connecte', message: 'Connecte-toi pour continuer.' }, { status: 401, statusText: 'Unauthorized' });
    await attendre();
    expect(navigation).toHaveBeenCalledWith('/connexion');
  });
});
