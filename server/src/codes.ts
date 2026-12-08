import type { Db } from './db.js';
import { badRequest } from './errors.js';

/** Majuscules, sans accents, uniquement lettres et chiffres (règle 4.9.2). */
export function normaliser(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function quatreLettres(source: string, impose?: string | null): string {
  if (impose) {
    const v = impose.toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(v)) throw badRequest('Le segment imposé doit contenir exactement 4 lettres ou chiffres');
    return v;
  }
  const lettres = normaliser(source).replace(/[0-9]/g, '');
  if (!lettres) throw badRequest('Impossible de dériver un segment de 4 lettres');
  return lettres.slice(0, 4).padEnd(4, 'X');
}

/** Segment MOLE : 4 lettres de la molécule (DCI) ou du nom (4.2). */
export const segmentMole = (source: string, impose?: string | null) => quatreLettres(source, impose);

/** Segment NOM du fournisseur (4.5). */
export const segmentNomFournisseur = (raison: string, impose?: string | null) => quatreLettres(raison, impose);

/** Segment DOSE : mg sur 4 chiffres, 0000 si non précisé (4.2). */
export function segmentDose(dosageMg: number | null | undefined): string {
  if (dosageMg == null || dosageMg === 0) return '0000';
  if (!Number.isInteger(dosageMg) || dosageMg < 0 || dosageMg > 9999)
    throw badRequest('Le dosage doit être un entier en mg entre 0 et 9999');
  return String(dosageMg).padStart(4, '0');
}

export function codeProduitBase(cat: string, mole: string, dose: string, forme: string): string {
  return `${cat}-${mole}-${dose}-${forme}`;
}

export function formatReference(prefixe: string, n: number, largeur: number): string {
  return `${prefixe}-${String(n).padStart(largeur, '0')}`;
}

export function aamm(d: string | Date): string {
  const date = typeof d === 'string' ? new Date(`${d.slice(0, 10)}T00:00:00Z`) : d;
  const yy = String(date.getUTCFullYear() % 100).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${yy}${mm}`;
}

export const annee = (d: Date = new Date()) => String(d.getUTCFullYear());

/**
 * Compteur atomique : un seul UPDATE … RETURNING, sûr en cas de créations simultanées
 * (la ligne est verrouillée jusqu'à la fin de la transaction appelante). Jamais de réutilisation.
 */
export async function prochainNumero(db: Db, cle: string): Promise<number> {
  const r = await db.query(
    `INSERT INTO compteur (cle, valeur) VALUES ($1, 1)
     ON CONFLICT (cle) DO UPDATE SET valeur = compteur.valeur + 1
     RETURNING valeur`,
    [cle],
  );
  return r.rows[0].valeur as number;
}

/** Génère une référence « PREFIXE-NNNN » à partir du compteur du même nom. */
export async function genererReference(db: Db, prefixe: string, largeur: number): Promise<string> {
  return formatReference(prefixe, await prochainNumero(db, prefixe), largeur);
}

export const refs = {
  achat: (db: Db) => genererReference(db, `ACH-${annee()}`, 4),
  vente: (db: Db) => genererReference(db, `VEN-${annee()}`, 5),
  reception: (db: Db) => genererReference(db, `REC-${annee()}`, 5),
  mouvement: (db: Db) => genererReference(db, `MVT-${annee()}`, 6),
  facture: (db: Db) => genererReference(db, `FAC-${annee()}`, 5),
  paiement: (db: Db) => genererReference(db, `PAY-${annee()}`, 5),
  livraison: (db: Db) => genererReference(db, `LIV-${annee()}`, 5),
  reclamation: (db: Db) => genererReference(db, `RCL-${annee()}`, 4),
  avoir: (db: Db) => genererReference(db, `AVR-${annee()}`, 5),
  client: (db: Db, type: 'B2B' | 'B2C') => genererReference(db, `CLI-${type}`, 4),
  fournisseur: (db: Db, seg: string) => genererReference(db, `FOU-${seg}`, 2),
  lot: (db: Db, dateRef: string | Date) => genererReference(db, `LOT-${aamm(dateRef)}`, 3),
  /** Variante : 1er = code de base, puis -2, -3… (4.2). */
  produit: async (db: Db, base: string) => {
    const n = await prochainNumero(db, `PRD-${base}`);
    return n === 1 ? base : `${base}-${n}`;
  },
};
