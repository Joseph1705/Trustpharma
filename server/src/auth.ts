import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { HttpError, forbidden } from './errors.js';

export const ROLES = ['ADMINISTRATEUR', 'RESPONSABLE_ACHATS', 'MAGASINIER', 'LIVREUR', 'VENDEUR', 'COMPTABLE', 'RESPONSABLE'] as const;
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

/** Rôles qui voient les coûts d'achat, la valeur du stock et les marges. */
const ROLES_FINANCE: Role[] = ['ADMINISTRATEUR', 'RESPONSABLE', 'RESPONSABLE_ACHATS', 'COMPTABLE'];
export const voitCouts = (u?: Utilisateur) => !!u && u.roles.some((r) => ROLES_FINANCE.includes(r));

/** Un livreur sans autre rôle ne voit que ses livraisons. */
export const livreurSeul = (u?: Utilisateur) => !!u && u.roles.length > 0 && u.roles.every((r) => r === 'LIVREUR');

// Champs de coût retirés des réponses pour les rôles qui n'en ont pas besoin (magasinier, vendeur, livreur).
const CHAMPS_COUT = new Set(['prix_achat', 'prix_achat_reference', 'prix_achat_unitaire', 'valeur_stock', 'valeur_perimee',
  'cout_ventes', 'cout_possession', 'cout_unitaire', 'marge']);
// Sur les achats et réceptions, tous les montants sont des coûts d'achat.
const CHAMPS_COUT_ACHATS = new Set([...CHAMPS_COUT, 'montant_total', 'montant_ligne', 'remise']);

function retirer(v: any, champs: Set<string>): any {
  if (Array.isArray(v)) return v.map((x) => retirer(x, champs));
  if (v && typeof v === 'object' && !(v instanceof Date) && !Buffer.isBuffer(v)) {
    const o: any = {};
    for (const [k, x] of Object.entries(v)) if (!champs.has(k)) o[k] = retirer(x, champs);
    return o;
  }
  return v;
}

/** À placer après requireAuth : filtre les réponses JSON selon le droit de voir les coûts. */
export function masquerCouts(req: Request, res: Response, next: NextFunction) {
  if (voitCouts(req.user) || res.locals.coutsMasques) return next();
  res.locals.coutsMasques = true;
  const champs = /^\/(api\/)?(achats|receptions)(\/|$)/.test(req.originalUrl.replace(/\?.*$/, '')) ? CHAMPS_COUT_ACHATS : CHAMPS_COUT;
  const json = res.json.bind(res);
  res.json = (corps: any) => json(retirer(corps, champs));
  next();
}

/** Chemins (méthode + motif) qu'un livreur sans autre rôle peut appeler. */
const ROUTES_LIVREUR: [string, RegExp][] = [
  ['GET', /^\/api\/livraisons\/?$/],
  ['GET', /^\/api\/parametres\/?$/],
  ['GET', /^\/api\/notifications\/?$/],
  ['POST', /^\/api\/ventes\/\d+\/livraison\/statut\/?$/],
];
export function cantonnerLivreur(req: Request, _res: Response, next: NextFunction) {
  if (!livreurSeul(req.user)) return next();
  const chemin = req.originalUrl.replace(/\?.*$/, '');
  if (ROUTES_LIVREUR.some(([m, re]) => m === req.method && re.test(chemin))) return next();
  next(forbidden());
}
