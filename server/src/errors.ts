export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}
export const badRequest = (m: string, d?: unknown) => new HttpError(400, m, d);
export const notFound = (m = 'Introuvable') => new HttpError(404, m);
export const conflict = (m: string, d?: unknown) => new HttpError(409, m, d);
export const forbidden = (m = 'Action non autorisée pour votre rôle') => new HttpError(403, m);
export const unprocessable = (m: string, d?: unknown) => new HttpError(422, m, d);
