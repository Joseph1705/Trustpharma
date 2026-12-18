import { Router } from 'express';
import { z } from 'zod';
import { getPool, one, many, tx } from '../db.js';
import { COOKIE, ROLES, hashPassword, requireAuth, requireRole, setSessionCookie, signSession, verifyPassword, uid, cantonnerLivreur, masquerCouts } from '../auth.js';
import { HttpError, badRequest, notFound, conflict } from '../errors.js';
import { parse, texte, texteOpt, idParam } from '../validate.js';
import { journaliser } from '../audit.js';
import { COMPTE_BOUTIQUE } from '../services/boutique.js';

export const authRouter = Router();

// Limitation simple des tentatives de connexion (par login + IP), en mémoire.
const tentatives = new Map<string, { n: number; jusqua: number }>();
const MAX_TENTATIVES = 8;

authRouter.post('/login', async (req, res) => {
  const { login, mot_de_passe } = parse(z.object({ login: texte(50), mot_de_passe: z.string().min(1).max(200) }), req.body);
  const cle = `${login.toLowerCase()}|${req.ip}`;
  const t = tentatives.get(cle);
  if (t && t.n >= MAX_TENTATIVES && t.jusqua > Date.now())
    throw new HttpError(429, 'Trop de tentatives. Réessayez dans quelques minutes.');
  const u = await one(getPool(), 'SELECT * FROM utilisateur WHERE lower(login) = lower($1)', [login]);
  const ok = u && u.actif && (await verifyPassword(mot_de_passe, u.mot_de_passe_hash));
  if (!ok) {
    tentatives.set(cle, { n: (t && t.jusqua > Date.now() ? t.n : 0) + 1, jusqua: Date.now() + 10 * 60_000 });
    throw new HttpError(401, 'Identifiant ou mot de passe incorrect');
  }
  tentatives.delete(cle);
  const roles = (await many(getPool(), 'SELECT r.libelle FROM utilisateur_role ur JOIN role r USING (id_role) WHERE id_utilisateur = $1', [u.id_utilisateur])).map((r) => r.libelle);
  const user = { id: u.id_utilisateur, login: u.login, nom: u.nom, prenom: u.prenom, roles };
  setSessionCookie(res, signSession(user));
  res.json(user);
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => res.json(req.user));

// ---------------------------------------------------------------- Utilisateurs (administrateur)

export const adminRouter = Router();
adminRouter.use(requireAuth, cantonnerLivreur, masquerCouts);

const utilisateurSchema = z.object({
  login: z.string().trim().regex(/^[a-zA-Z0-9._-]{3,50}$/, '3 à 50 caractères : lettres, chiffres, . _ -'),
  mot_de_passe: z.string().min(10, '10 caractères minimum').max(200).optional(),
  nom: texte(100),
  prenom: texteOpt(100),
  email: z.string().trim().email().max(150).optional().nullable().or(z.literal('').transform(() => null)),
  telephone: texteOpt(30),
  actif: z.boolean().optional(),
  roles: z.array(z.enum(ROLES)).min(1, 'Attribuez au moins un rôle'),
});

adminRouter.get('/utilisateurs', requireRole('ADMINISTRATEUR'), async (_req, res) => {
  res.json(await many(getPool(), `
    SELECT u.id_utilisateur, u.login, u.nom, u.prenom, u.email, u.telephone, u.actif, u.date_creation,
           COALESCE(array_agg(r.libelle ORDER BY r.libelle) FILTER (WHERE r.libelle IS NOT NULL), '{}') AS roles
    FROM utilisateur u LEFT JOIN utilisateur_role ur USING (id_utilisateur) LEFT JOIN role r USING (id_role)
    WHERE u.login <> $1 GROUP BY u.id_utilisateur ORDER BY u.nom`, [COMPTE_BOUTIQUE]));
});

adminRouter.get('/roles', async (_req, res) => res.json(await many(getPool(), 'SELECT * FROM role ORDER BY id_role')));

async function ecrireRoles(db: any, idUtilisateur: number, roles: string[]) {
  await db.query('DELETE FROM utilisateur_role WHERE id_utilisateur = $1', [idUtilisateur]);
  await db.query(
    `INSERT INTO utilisateur_role (id_utilisateur, id_role) SELECT $1, id_role FROM role WHERE libelle = ANY($2::text[])`,
    [idUtilisateur, roles],
  );
}

adminRouter.post('/utilisateurs', requireRole('ADMINISTRATEUR'), async (req, res) => {
  const d = parse(utilisateurSchema, req.body);
  if (!d.mot_de_passe) throw badRequest('Le mot de passe est obligatoire à la création');
  const hash = await hashPassword(d.mot_de_passe);
  const u = await tx(async (c) => {
    const u = await one(c, `INSERT INTO utilisateur (login, mot_de_passe_hash, nom, prenom, email, telephone)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING id_utilisateur, login`, [d.login, hash, d.nom, d.prenom, d.email ?? null, d.telephone]);
    await ecrireRoles(c, u.id_utilisateur, d.roles);
    await journaliser(c, uid(req), 'CREATION_UTILISATEUR', 'utilisateur', u.id_utilisateur, { roles: d.roles });
    return u;
  });
  res.status(201).json(u);
});

adminRouter.put('/utilisateurs/:id', requireRole('ADMINISTRATEUR'), async (req, res) => {
  const id = idParam(req.params.id);
  const d = parse(utilisateurSchema, req.body);
  if (id === uid(req) && (d.actif === false || !d.roles.includes('ADMINISTRATEUR')))
    throw conflict('Vous ne pouvez pas retirer vos propres droits d’administrateur');
  await tx(async (c) => {
    const tech = await one(c, 'SELECT 1 FROM utilisateur WHERE id_utilisateur = $1 AND login = $2', [id, COMPTE_BOUTIQUE]);
    if (tech) throw conflict('Le compte technique de la boutique en ligne ne se modifie pas');
    const r = await one(c, `UPDATE utilisateur SET login=$2, nom=$3, prenom=$4, email=$5, telephone=$6, actif=COALESCE($7, actif)
      WHERE id_utilisateur=$1 RETURNING id_utilisateur`, [id, d.login, d.nom, d.prenom, d.email ?? null, d.telephone, d.actif ?? null]);
    if (!r) throw notFound('Utilisateur introuvable');
    if (d.mot_de_passe) await c.query('UPDATE utilisateur SET mot_de_passe_hash=$2 WHERE id_utilisateur=$1', [id, await hashPassword(d.mot_de_passe)]);
    await ecrireRoles(c, id, d.roles);
    await journaliser(c, uid(req), 'MODIFICATION_UTILISATEUR', 'utilisateur', id, { roles: d.roles, actif: d.actif });
  });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- Paramètres

adminRouter.get('/parametres', async (_req, res) => {
  const rows = await many(getPool(), 'SELECT cle, valeur FROM parametre');
  res.json(Object.fromEntries(rows.map((r) => [r.cle, r.valeur])));
});

adminRouter.put('/parametres', requireRole('ADMINISTRATEUR'), async (req, res) => {
  const d = parse(z.object({
    devise: z.string().trim().regex(/^[A-Z]{3}$/, 'code ISO à 3 lettres (ex. CDF, USD)').optional(),
    taux_tva: z.coerce.number().min(0).max(100).optional(),
    jours_alerte_peremption: z.coerce.number().int().min(1).max(730).optional(),
  }), req.body);
  await tx(async (c) => {
    for (const [k, v] of Object.entries(d)) if (v !== undefined)
      await c.query('INSERT INTO parametre (cle, valeur) VALUES ($1,$2) ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur', [k, String(v)]);
    await journaliser(c, uid(req), 'MODIFICATION_PARAMETRES', 'parametre', null, d);
  });
  res.json({ ok: true });
});

adminRouter.get('/journal', requireRole('RESPONSABLE'), async (_req, res) => {
  res.json(await many(getPool(), `SELECT j.*, u.login FROM journal_audit j LEFT JOIN utilisateur u USING (id_utilisateur)
    ORDER BY j.date_action DESC LIMIT 200`));
});
