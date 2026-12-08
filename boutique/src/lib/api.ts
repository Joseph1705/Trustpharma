export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: any) {
    super(message);
  }
}

async function requete<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/boutique${url}`, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
  if (!r.ok) throw new ApiError(r.status, data?.erreur ?? `Erreur ${r.status}`, data?.details);
  return data as T;
}

export const api = {
  get: <T = any>(url: string) => requete<T>('GET', url),
  post: <T = any>(url: string, body?: unknown) => requete<T>('POST', url, body ?? {}),
  put: <T = any>(url: string, body: unknown) => requete<T>('PUT', url, body),
};

export const urlImage = (p: { id_produit: number; image_maj?: string | null }) =>
  p.image_maj ? `/api/produits/${p.id_produit}/image?v=${encodeURIComponent(p.image_maj)}` : null;
