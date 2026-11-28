import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { HttpError, forbidden } from './errors.js';

export const ROLES = ['ADMINISTRATEUR', 'RESPONSABLE_ACHATS', 'MAGASINIER', 'VENDEUR', 'RESPONSABLE'] as const;
export type Role = (typeof ROLES)[number];

export interface Utilisateur {
  id: number;
  login: string;
  nom: string;
  prenom: string | null;
  roles: Role[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: Utilisateur;
    }
  }
}

export const COOKIE = 'tp_session';
const DUREE_SESSION_S = 60 * 60 * 10; // 10 h : une journée de travail

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) {
    if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET manquant ou trop court (16 caractères minimum)');
    return 'dev-only-secret-not-for-production';
  }
  return s;
}

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
export const verifyPassword = (p: string, h: string) => bcrypt.compare(p, h);

export function signSession(u: Utilisateur): string {
  return jwt.sign({ sub: String(u.id), login: u.login, nom: u.nom, prenom: u.prenom, roles: u.roles }, secret(), {
    expiresIn: DUREE_SESSION_S,
  });
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: DUREE_SESSION_S * 1000,
    path: '/',
  });
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next(new HttpError(401, 'Connectez-vous pour continuer'));
  try {
    const p = jwt.verify(token, secret()) as jwt.JwtPayload;
    req.user = { id: Number(p.sub), login: p.login, nom: p.nom, prenom: p.prenom ?? null, roles: p.roles };
    next();
  } catch {
    next(new HttpError(401, 'Session expirée, reconnectez-vous'));
  }
}

/** L'administrateur a tous les droits ; sinon il faut l'un des rôles listés. */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const r = req.user?.roles ?? [];
    if (r.includes('ADMINISTRATEUR') || roles.some((x) => r.includes(x))) return next();
    next(forbidden());
  };
}

export const uid = (req: Request) => req.user!.id;
