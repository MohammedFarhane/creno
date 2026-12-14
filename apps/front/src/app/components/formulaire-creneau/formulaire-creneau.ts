/**
 * Formulaire d'un créneau, sur la page d'administration : pour en ajouter un, ou pour en modifier un
 * (SPEC.md, « Sur les pages », décisions du 14 décembre 2026). Il ne décide rien : il rend les champs remplis à la
 * page, qui les fait vérifier par le back. En modification, il part vide : seuls les champs remplis changeront.
 */
import { Component, computed, effect, ElementRef, input, output, viewChild } from '@angular/core';
import {
  LIBELLES_ESPACE,
  LIBELLES_NIVEAU,
  LIBELLES_TYPE_CRENEAU,
  NIVEAUX,
  TYPES_CRENEAU,
  type CreneauAffiche,
  type LieuAffiche,
} from '@creno/shared';
import { formaterPlage } from '../../format';

/** Les champs remplis, par nom de paramètre (`titre`, `lieuId`…). Les numéros sont déjà des nombres. */
export type ChampsSaisis = Record<string, string | number>;

/** Les champs dont la valeur est un nombre : le formulaire les rend comme tels. */
const CHAMPS_NUMERIQUES = new Set(['lieuId', 'nombrePlaces']);

@Component({
  selector: 'app-formulaire-creneau',
  templateUrl: './formulaire-creneau.html',
  styleUrl: './formulaire-creneau.css',
})
export class FormulaireCreneau {
  /** Les lieux, tels que `lister_lieux` les a rendus. */
  readonly lieux = input.required<readonly LieuAffiche[]>();

  /** Le créneau à modifier, ou `null` pour en ajouter un. */
  readonly creneau = input<CreneauAffiche | null>(null);

  /** Vrai pendant la vérification par le back : le bouton attend, un double envoi ne part pas. */
  readonly enCours = input(false);

  /** Les champs remplis, à l'envoi du formulaire. */
  readonly envoi = output<ChampsSaisis>();

  /** Clic sur « Fermer » : la page referme le formulaire. */
  readonly fermeture = output();

  protected readonly ajout = computed(() => this.creneau() === null);

  /** « samedi 19 décembre, 10:00 – 12:00 », pour rappeler le créneau modifié. */
  protected readonly quand = computed(() => {
    const creneau = this.creneau();
    return creneau === null ? '' : formaterPlage(creneau.debut, creneau.fin);
  });

  protected readonly types = TYPES_CRENEAU;
  protected readonly niveaux = NIVEAUX;
  protected readonly libelles = { type: LIBELLES_TYPE_CRENEAU, niveau: LIBELLES_NIVEAU, espace: LIBELLES_ESPACE };

  private readonly formulaire = viewChild<ElementRef<HTMLFormElement>>('formulaire');

  constructor() {
    // Un autre créneau à modifier : le formulaire repart vide, sans les valeurs tapées pour le précédent.
    effect(() => {
      this.creneau();
      this.formulaire()?.nativeElement.reset();
    });
  }

  /**
   * Envoi du formulaire : rend les champs remplis, sans les champs vides. En ajout, le navigateur exige chaque champ
   * (attribut `required`) ; la page revérifie avec le schéma partagé, et le back encore.
   */
  protected envoyer(evenement: SubmitEvent, formulaire: HTMLFormElement): void {
    // Sans cette ligne, le navigateur rechargerait la page.
    evenement.preventDefault();
    if (this.enCours()) {
      return;
    }
    const champs: ChampsSaisis = {};
    for (const [nom, valeur] of new FormData(formulaire)) {
      if (typeof valeur === 'string' && valeur.trim() !== '') {
        champs[nom] = CHAMPS_NUMERIQUES.has(nom) ? Number(valeur) : valeur.trim();
      }
    }
    this.envoi.emit(champs);
  }
}
