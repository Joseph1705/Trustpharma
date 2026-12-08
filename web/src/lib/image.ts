/** Taille max. du côté le plus long : assez pour une fiche produit, léger en base. */
const COTE_MAX = 1000;

/**
 * Réduit une photo avant envoi (les photos de téléphone font souvent 3 à 8 Mo).
 * Sortie WebP, ou JPEG si le navigateur ne sait pas encoder le WebP.
 */
export async function preparerImage(fichier: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(fichier.type)) throw new Error('Choisissez une image JPEG, PNG ou WebP');
  const bmp = await createImageBitmap(fichier).catch(() => { throw new Error('Image illisible'); });
  const k = Math.min(1, COTE_MAX / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; // fond blanc pour les PNG transparents convertis
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const enBlob = (type: string) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.85));
  const webp = await enBlob('image/webp');
  const blob = webp && webp.type === 'image/webp' ? webp : await enBlob('image/jpeg');
  if (!blob) throw new Error('Conversion de l’image impossible');
  if (blob.size > 2 * 1024 * 1024) throw new Error('Image trop lourde même après réduction (2 Mo maximum)');
  return blob;
}

export const urlImageProduit = (p: { id_produit: number; image_maj?: string | null }) =>
  p.image_maj ? `/api/produits/${p.id_produit}/image?v=${encodeURIComponent(p.image_maj)}` : null;
