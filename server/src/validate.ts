import { z } from 'zod';
import { badRequest } from './errors.js';

export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    const champ = first.path.join('.');
    throw badRequest(champ ? `${champ} : ${first.message}` : first.message, r.error.issues);
  }
  return r.data;
}

export const id = z.coerce.number().int().positive();
export const montant = z.coerce.number().min(0).multipleOf(0.01);
export const texte = (max: number) => z.string().trim().min(1).max(max);
export const texteOpt = (max: number) =>
  z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
export const dateIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date attendue au format AAAA-MM-JJ');
export const idParam = (v: unknown) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw badRequest('Identifiant invalide');
  return n;
};
