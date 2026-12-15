/**
 * Carte d'un créneau, affichée sous la réponse du bot et sur la page d'administration (SPEC.md, « Sorties », « Dans le chat »).
 * Toutes les valeurs viennent du serveur d'outils, jamais du texte du modèle : places restantes et météo
 * sont celles calculées par le code. Le statut n'est montré qu'au responsable.
 */
import { Component, computed, input } from '@angular/core';
import {
  LIBELLES_CRITERE_METEO,
  LIBELLES_ESPACE,
  LIBELLES_NIVEAU,
  LIBELLES_STATUT_CRENEAU,
  LIBELLES_TYPE_CRENEAU,
  LIBELLES_VERDICT_METEO,
  type CreneauAffiche,
} from '@creno/shared';
import { formaterNombre, formaterPlage } from '../../format';

@Component({
  selector: 'app-carte-creneau',
  templateUrl: './carte-creneau.html',
  styleUrl: './carte-creneau.css',
})
export class CarteCreneau {
  /** Le créneau, tel que le serveur d'outils l'a rendu. */
  readonly creneau = input.required<CreneauAffiche>();

  /** Vrai pour le responsable : la carte montre alors le statut, de façon visible. */
  readonly afficherStatut = input(false);

  protected readonly libelles = {
    type: LIBELLES_TYPE_CRENEAU,
    espace: LIBELLES_ESPACE,
    niveau: LIBELLES_NIVEAU,
    statut: LIBELLES_STATUT_CRENEAU,
    verdict: LIBELLES_VERDICT_METEO,
    critere: LIBELLES_CRITERE_METEO,
  };

  protected readonly quand = computed(() => formaterPlage(this.creneau().debut, this.creneau().fin));

  /** Les prévisions en une ligne : « 5 à 8 °C · pluie 0 mm (0,4 mm les 24 h avant) · humidité 85 % au plus · vent 20 km/h au plus ». */
  protected readonly previsions = computed(() => {
    const previsions = this.creneau().meteo?.previsions;
    if (!previsions) {
      return null;
    }
    const temperature = `${formaterNombre(previsions.temperatureMinC)} à ${formaterNombre(previsions.temperatureMaxC)} °C`;
    const pluie = `pluie ${formaterNombre(previsions.pluieSeanceMm)} mm (${formaterNombre(previsions.pluie24hAvantMm)} mm les 24 h avant)`;
    const humidite = `humidité ${formaterNombre(previsions.humiditeMaxPourcent)} % au plus`;
    const vent = `vent ${formaterNombre(previsions.ventMaxKmh)} km/h au plus`;
    return `${temperature} · ${pluie} · ${humidite} · ${vent}`;
  });
}
