import type { Request, Response } from 'express';
import type { Db } from '../db.js';
import { one } from '../db.js';
import { badRequest, notFound } from '../errors.js';

export const TAILLE_MAX_IMAGE = 2 * 1024 * 1024;

/** Type réel d'après les premiers octets : on ne se fie pas à l'en-tête Content-Type envoyé. */
export function typeImage(b: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export async function enregistrerImageProduit(db: Db, idProduit: number, contenu: unknown) {
  if (!Buffer.isBuffer(contenu) || contenu.length === 0) throw badRequest('Envoyez une image JPEG, PNG ou WebP');
  if (contenu.length > TAILLE_MAX_IMAGE) throw badRequest('Image trop lourde : 2 Mo maximum');
  const type = typeImage(contenu);
  if (!type) throw badRequest('Format non reconnu : JPEG, PNG ou WebP uniquement');
  const p = await one(db, 'SELECT id_produit FROM produit WHERE id_produit = $1 FOR UPDATE', [idProduit]);
  if (!p) throw notFound('Produit introuvable');
  await db.query(
    `INSERT INTO produit_image (id_produit, type_mime, contenu, taille) VALUES ($1,$2,$3,$4)
     ON CONFLICT (id_produit) DO UPDATE SET type_mime = EXCLUDED.type_mime, contenu = EXCLUDED.contenu,
       taille = EXCLUDED.taille, date_maj = NOW()`,
    [idProduit, type, contenu, contenu.length],
  );
  return one(db, 'UPDATE produit SET image_maj = NOW() WHERE id_produit = $1 RETURNING id_produit, image_maj', [idProduit]);
}

export async function supprimerImageProduit(db: Db, idProduit: number) {
  await db.query('DELETE FROM produit_image WHERE id_produit = $1', [idProduit]);
  const r = await one(db, 'UPDATE produit SET image_maj = NULL WHERE id_produit = $1 RETURNING id_produit', [idProduit]);
  if (!r) throw notFound('Produit introuvable');
  return { ok: true };
}

/** Sert l'image ; l'URL porte ?v=<image_maj>, donc on peut la garder longtemps en cache. */
export async function servirImageProduit(db: Db, idProduit: number, req: Request, res: Response) {
  const img = await one(db, 'SELECT type_mime, contenu, date_maj FROM produit_image WHERE id_produit = $1', [idProduit]);
  if (!img) throw notFound('Pas d’image pour ce produit');
  res.setHeader('Content-Type', img.type_mime);
  res.setHeader('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
  res.setHeader('Content-Security-Policy', "default-src 'none'");
  res.setHeader('Last-Modified', new Date(img.date_maj).toUTCString());
  res.end(img.contenu);
}
