/** Tests de la règle de chevauchement (SPEC.md, « Règles métier », Réserver). */
import { describe, expect, it } from 'vitest';
import { premierChevauchement, seChevauchent } from './chevauchement.js';

function seance(debut: string, fin: string) {
  return { debut: new Date(`2026-12-13T${debut}:00+01:00`), fin: new Date(`2026-12-13T${fin}:00+01:00`) };
}

describe('seChevauchent', () => {
  it('détecte une séance qui commence avant la fin de l’autre', () => {
    expect(seChevauchent(seance('10:00', '12:00'), seance('11:00', '13:00'))).toBe(true);
    expect(seChevauchent(seance('11:00', '13:00'), seance('10:00', '12:00'))).toBe(true);
  });

  it('détecte une séance incluse dans l’autre, ou identique', () => {
    expect(seChevauchent(seance('10:00', '14:00'), seance('11:00', '12:00'))).toBe(true);
    expect(seChevauchent(seance('10:00', '12:00'), seance('10:00', '12:00'))).toBe(true);
  });

  it('ne compte pas deux séances qui se touchent', () => {
    expect(seChevauchent(seance('10:00', '12:00'), seance('12:00', '14:00'))).toBe(false);
    expect(seChevauchent(seance('12:00', '14:00'), seance('10:00', '12:00'))).toBe(false);
  });

  it('ne compte pas deux séances séparées', () => {
    expect(seChevauchent(seance('08:00', '09:00'), seance('18:00', '20:00'))).toBe(false);
  });
});

describe('premierChevauchement', () => {
  it('renvoie la séance réservée en conflit, pour que le refus puisse la nommer', () => {
    const reservees = [
      { ...seance('08:00', '10:00'), titre: 'Matin' },
      { ...seance('11:30', '13:00'), titre: 'Midi' },
    ];
    expect(premierChevauchement(seance('10:00', '12:00'), reservees)?.titre).toBe('Midi');
  });

  it('ne renvoie rien sans conflit', () => {
    expect(premierChevauchement(seance('10:00', '12:00'), [seance('08:00', '10:00')])).toBeUndefined();
    expect(premierChevauchement(seance('10:00', '12:00'), [])).toBeUndefined();
  });
});
