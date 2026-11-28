import { badRequest } from './errors.js';

/** Calculs monétaires en centimes entiers : jamais de flottant pour les montants (section 5). */
export const toCents = (v: number) => Math.round(v * 100);
export const fromCents = (c: number) => c / 100;

export function montantLigne(quantite: number, prixUnitaire: number, remise: number): number {
  const brut = quantite * toCents(prixUnitaire);
  const net = brut - toCents(remise);
  if (net < 0) throw badRequest('La remise dépasse le montant de la ligne');
  return fromCents(net);
}

export const somme = (vals: number[]) => fromCents(vals.reduce((a, v) => a + toCents(v), 0));

export function ttc(ht: number, tauxTva: number): number {
  return fromCents(toCents(ht) + Math.round((toCents(ht) * tauxTva) / 100));
}
