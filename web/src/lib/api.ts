export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: any) {
    super(message);
  }
}

async function requete<T>(method: string, url: string, body?: unknown): Promise<T> {
  const binaire = body instanceof Blob;
  const r = await fetch(`/api${url}`, {
    method,
    credentials: 'same-origin',
    headers: binaire ? { 'Content-Type': (body as Blob).type || 'application/octet-stream' } : body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: binaire ? (body as Blob) : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
  if (!r.ok) {
    if (r.status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('tp:deconnecte'));
    throw new ApiError(r.status, data?.erreur ?? `Erreur ${r.status}`, data?.details);
  }
  return data as T;
}

export const api = {
  get: <T = any>(url: string) => requete<T>('GET', url),
  post: <T = any>(url: string, body?: unknown) => requete<T>('POST', url, body ?? {}),
  put: <T = any>(url: string, body: unknown) => requete<T>('PUT', url, body),
  del: <T = any>(url: string) => requete<T>('DELETE', url),
  /** Envoi d'un fichier brut (image) */
  putFichier: <T = any>(url: string, fichier: Blob) => requete<T>('PUT', url, fichier),
};

export function qs(params: Record<string, string | number | null | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}
