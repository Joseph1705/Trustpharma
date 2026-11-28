import { describe, it, expect } from 'vitest';
import {
  normaliser, segmentMole, segmentDose, codeProduitBase, segmentNomFournisseur,
  formatReference, aamm,
} from '../src/codes.js';

describe('codification (section 4)', () => {
  it('normalise en majuscules sans accents ni espaces', () => {
    expect(normaliser('Oméprazole 20 mg')).toBe('OMEPRAZOLE20MG');
    expect(normaliser('Artéméther/Luméfantrine')).toBe('ARTEMETHERLUMEFANTRINE');
  });

  it('prend 4 lettres de la molécule, complète par X si trop court', () => {
    expect(segmentMole('Paracétamol')).toBe('PARA');
    expect(segmentMole('Amoxicilline')).toBe('AMOX');
    expect(segmentMole('Fer')).toBe('FERX');
  });

  it('accepte un segment molécule imposé (ex. ARLU, VITC, NACL)', () => {
    expect(segmentMole('Artéméther/Luméfantrine', 'arlu')).toBe('ARLU');
    expect(() => segmentMole('x', 'A-B')).toThrow();
  });

  it('dosage en mg sur 4 chiffres, 0000 si non précisé', () => {
    expect(segmentDose(500)).toBe('0500');
    expect(segmentDose(1000)).toBe('1000');
    expect(segmentDose(20)).toBe('0020');
    expect(segmentDose(null)).toBe('0000');
    expect(() => segmentDose(12000)).toThrow();
  });

  it('assemble CAT-MOLE-DOSE-FORME', () => {
    expect(codeProduitBase('ANL', 'PARA', '0500', 'CP')).toBe('ANL-PARA-0500-CP');
    expect(codeProduitBase('ATB', 'AMOX', '1000', 'GE')).toBe('ATB-AMOX-1000-GE');
  });

  it('segment fournisseur : 4 lettres du nom', () => {
    expect(segmentNomFournisseur('Tropical Pharma')).toBe('TROP');
    expect(segmentNomFournisseur('Shalina Healthcare')).toBe('SHAL');
    expect(segmentNomFournisseur('Pharmakina', 'phkn')).toBe('PHKN');
  });

  it('références avec zéros à gauche', () => {
    expect(formatReference('ACH-2026', 1, 4)).toBe('ACH-2026-0001');
    expect(formatReference('VEN-2026', 1, 5)).toBe('VEN-2026-00001');
    expect(formatReference('LOT-2501', 1000, 3)).toBe('LOT-2501-1000');
  });

  it('AAMM depuis une date', () => {
    expect(aamm('2025-01-15')).toBe('2501');
    expect(aamm(new Date(Date.UTC(2026, 10, 21)))).toBe('2611');
  });
});
