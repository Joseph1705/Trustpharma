import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError } from './errors.js';
import { authRouter, adminRouter } from './routes/admin.js';
import { referentielsRouter } from './routes/referentiels.js';
import { operationsRouter } from './routes/operations.js';
import { boutiqueRouter, publicRouter } from './routes/boutique.js';

/** Traduit les erreurs PostgreSQL en messages compréhensibles. */
function erreurPg(e: any): HttpError | null {
  if (!e || typeof e.code !== 'string') return null;
  switch (e.code) {
    case '23505': {
      const champ = /Key \(([^)]+)\)/.exec(e.detail ?? '')?.[1];
      return new HttpError(409, champ ? `Cette valeur existe déjà (${champ})` : 'Cette valeur existe déjà');
    }
    case '23503': return new HttpError(422, 'Référence inexistante ou encore utilisée');
    case '23514': return new HttpError(422, e.message?.includes('figé') || e.message?.includes('historique') ? e.message : 'Valeur refusée par une règle de gestion');
    case '22P02': case '22007': case '22008': return new HttpError(400, 'Format de donnée invalide');
    case '40P01': return new HttpError(409, 'Opération concurrente : réessayez');
    default: return null;
  }
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Nombre de proxys devant l'API (hébergeur) ; par défaut, seul un proxy local est cru.
  app.set('trust proxy', Number(process.env.TRUST_PROXY) || 'loopback');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/sante', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api/boutique', boutiqueRouter);
  app.use('/api', publicRouter);
  app.use('/api', adminRouter);
  app.use('/api', referentielsRouter);
  app.use('/api', operationsRouter);
  app.use('/api', (_req, res) => res.status(404).json({ erreur: 'Route inconnue' }));

  // Boutique en ligne (application séparée, servie sous /boutique/)
  const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const boutiqueDist = join(racine, 'boutique', 'dist');
  if (existsSync(boutiqueDist)) {
    app.get(/^\/boutique$/, (_req, res) => res.redirect(301, '/boutique/'));
    app.use('/boutique', express.static(boutiqueDist, { index: false, maxAge: '1h' }));
    app.get(/^\/boutique\/.*/, (_req, res) => res.sendFile(join(boutiqueDist, 'index.html')));
  }

  const webDist = join(racine, 'web', 'dist');
  if (existsSync(webDist)) {
    app.use(express.static(webDist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(webDist, 'index.html')));
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ erreur: 'Corps de requête JSON invalide' });
    const e = err instanceof HttpError ? err : erreurPg(err);
    if (e) return res.status(e.status).json({ erreur: e.message, details: e.details });
    console.error(err);
    res.status(500).json({ erreur: 'Erreur interne. L’opération n’a pas été enregistrée.' });
  });
  return app;
}
