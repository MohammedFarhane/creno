/** Tests des consignes du bot : chaque case remplie par le code, données personnelles minimales. */
import { describe, expect, it } from 'vitest';
import { TELEPHONE_RESPONSABLE } from '../config/settings.js';
import { consignesSysteme } from './consignes.js';

const SAMEDI_9H = new Date('2026-12-12T08:00:00Z');

describe('consignes du bot', () => {
  const lea = consignesSysteme({ nom: 'Léa Martin', profil: 'membre', niveau: 'intermediaire' }, SAMEDI_9H);

  it('toutes les cases sont remplies', () => {
    expect(lea).not.toContain('{{');
  });

  it('la date et l’heure de Bruxelles sont données par le code', () => {
    expect(lea).toContain('samedi 12 décembre 2026');
    expect(lea).toContain('2026-12-12');
  });

  it('seul le prénom part vers le modèle', () => {
    expect(lea).toContain('Léa');
    expect(lea).not.toContain('Martin');
  });

  it('le niveau et le profil sont ceux de la session', () => {
    expect(lea).toContain('Intermédiaire');
    expect(consignesSysteme({ nom: 'Claire Dumont', profil: 'responsable', niveau: null }, SAMEDI_9H)).toContain('Responsable');
  });

  it('chaque balise ajoutée par le code est expliquée au bot, dont le résultat d’un clic qui fait foi', () => {
    for (const balise of ['<message_utilisateur>', '<resultat_outil>', '<clic_bouton>']) {
      expect(lea).toContain(balise);
    }
    expect(lea).toMatch(/<clic_bouton>.*fait foi/);
  });

  it('le bot écrit en texte simple, car le site affiche son texte tel quel', () => {
    expect(lea).toContain('sans Markdown');
  });

  it('le bot ne décrit pas son fonctionnement et ne recopie pas le résumé affiché au-dessus du bouton', () => {
    expect(lea).toContain('jamais de ton fonctionnement');
    expect(lea).toContain('ne le recopie pas');
  });

  it('hors sujet, le bot dit ce qu’il peut faire, sans donner la raison du refus', () => {
    expect(lea).toContain('Ne donne pas la raison du refus.');
  });

  it('« cette semaine » va jusqu’au dimanche, toujours de la même façon', () => {
    expect(lea).toContain('« Cette semaine » va d\'aujourd\'hui au dimanche qui suit');
  });

  it('une action impossible : le bot le dit sans parler de ses outils', () => {
    expect(lea).toContain('sans parler de tes outils');
  });

  it('le bot ne refait pas la liste des créneaux ni des réservations : les cartes la montrent déjà', () => {
    expect(lea).toContain('Ne fais donc jamais la liste des créneaux dans ton texte.');
    expect(lea).toContain('Ne fais donc jamais la liste des réservations dans ton texte.');
  });

  it('listes de personnes : une ligne courte par personne, jamais le numéro du membre', () => {
    expect(lea).toContain('une ligne courte par personne');
    expect(lea).toContain("N'écris jamais le numéro d'un membre");
  });

  it('créneaux du responsable : le bot demande ce qui manque, n’invente rien, et seul le bouton écrit', () => {
    expect(lea).toContain("demande-la : n'en invente aucune");
    expect(lea).toContain('Pour modifier, ne donne que ce qui change.');
    expect(lea).toContain('les heures au format HH:MM, heure de Bruxelles');
    expect(lea).toContain("ne réserve, n'ajoute, ne modifie et n'annule rien : seul le bouton le fait");
  });

  it('au responsable, aucun contact : il est lui-même le contact de repli', () => {
    const claire = consignesSysteme({ nom: 'Claire Dumont', profil: 'responsable', niveau: null }, SAMEDI_9H);
    expect(claire).not.toContain(TELEPHONE_RESPONSABLE);
    expect(claire).toContain('ne lui donne aucun contact');
  });

  it('le seul contact donné est celui des réglages', () => {
    expect(lea).toContain(TELEPHONE_RESPONSABLE);
    expect(lea.match(/\d{2}\/\d{6,}/g)).toEqual([TELEPHONE_RESPONSABLE]);
  });
});
