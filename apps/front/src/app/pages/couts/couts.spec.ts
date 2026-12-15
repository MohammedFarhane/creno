/**
 * Tests de la page « Coûts » : le coût du jour face au plafond, le tableau jour par jour et son total, les boutons
 * de semaine vers le passé, les échecs du back. SPEC.md, « Sur les pages » (décisions du 15 décembre 2026).
 * Horloge fixée au mardi 15 décembre 2026.
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { ConsommationDuJour, CoutsReponse } from '@creno/shared';
import { CLAIRE } from '../../../donnees-de-test';
import { Session } from '../../services/session';
import { Couts } from './couts';

/** Adresses lues pour la semaine qui finit aujourd'hui, puis pour celle d'avant. */
const CETTE_SEMAINE = '/api/administration/couts?du=2026-12-09&au=2026-12-15';
const SEMAINE_D_AVANT = '/api/administration/couts?du=2026-12-02&au=2026-12-08';

/** Un jour sans appel. */
function jourVide(jour: string): ConsommationDuJour {
  return { jour, appels: 0, tokensEntree: 0, tokensSortie: 0, coutDollars: 0 };
}

/** Réponse du back pour la semaine du 9 au 15 décembre : deux jours avec des appels, les autres à zéro. */
const REPONSE: CoutsReponse = {
  jours: [
    { jour: '2026-12-09', appels: 31, tokensEntree: 156227, tokensSortie: 7649, coutDollars: 0.019451 },
    jourVide('2026-12-10'),
    jourVide('2026-12-11'),
    jourVide('2026-12-12'),
    jourVide('2026-12-13'),
    jourVide('2026-12-14'),
    { jour: '2026-12-15', appels: 4, tokensEntree: 20000, tokensSortie: 800, coutDollars: 0.0024 },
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

  /** Ouvre la page pour le responsable. La lecture de la semaine reste en attente : chaque test y répond. */
  async function ouvrir(): Promise<void> {
    vi.setSystemTime(new Date('2026-12-15T10:00:00+01:00'));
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

  it('à l’ouverture : la semaine qui finit aujourd’hui, puis le coût du jour face au plafond', async () => {
    await ouvrir();
    expect(page.querySelector('h1')!.textContent).toBe('Coûts du bot');
    expect(page.querySelector('.periode')!.textContent).toBe('Du mercredi 9 décembre au mardi 15 décembre');
    expect(page.querySelector('[role="status"]')!.textContent).toContain('Chargement des coûts');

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
    expect(cases(lignes[0]!)).toEqual(['mercredi 9 décembre', '31', `156${ESPACE}227`, `7${ESPACE}649`, '0,0195 $']);
    expect(cases(lignes[1]!)).toEqual(['jeudi 10 décembre', '0', '0', '0', '0,00 $']);
    expect(cases(page.querySelector('tfoot tr')!)).toEqual(['Total', '35', `176${ESPACE}227`, `8${ESPACE}449`, '0,0219 $']);
  });

  it('« Semaine suivante » est désactivé sur la semaine d’aujourd’hui : la page ne va jamais dans le futur', async () => {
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
    expect(page.querySelector('.periode')!.textContent).toBe('Du mercredi 2 décembre au mardi 8 décembre');
    // Pendant la lecture, les deux boutons attendent : une réponse lente n'en écrase pas une autre.
    expect(bouton('Semaine précédente').disabled).toBe(true);
    expect(bouton('Semaine suivante').disabled).toBe(true);
    back.expectOne(SEMAINE_D_AVANT).flush(REPONSE);
    await attendre();
    expect(bouton('Semaine suivante').disabled).toBe(false);

    bouton('Semaine suivante').click();
    back.expectOne(CETTE_SEMAINE).flush(REPONSE);
    await attendre();
    expect(page.querySelector('.periode')!.textContent).toBe('Du mercredi 9 décembre au mardi 15 décembre');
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
