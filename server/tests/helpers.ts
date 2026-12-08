import pg from 'pg';
import request from 'supertest';
import { setPool, closePool } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';

export const TEST_URL = process.env.TP_TEST_DATABASE_URL ?? 'postgresql://trustpharma:trustpharma@localhost:5432/trustpharma_test';

export async function resetDb() {
  const pool = new pg.Pool({ connectionString: TEST_URL, max: 10 });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  setPool(pool);
  await migrate(pool);
  return pool;
}

export async function creerUtilisateur(pool: pg.Pool, login: string, roles: string[]) {
  const hash = await hashPassword('motdepasse-test');
  const u = (await pool.query('INSERT INTO utilisateur (login, mot_de_passe_hash, nom) VALUES ($1,$2,$3) RETURNING id_utilisateur', [login, hash, login])).rows[0];
  await pool.query('INSERT INTO utilisateur_role SELECT $1, id_role FROM role WHERE libelle = ANY($2::text[])', [u.id_utilisateur, roles]);
  return u.id_utilisateur as number;
}

export const app = () => createApp();

import type { Server } from 'node:http';
let serveur: Server | null = null;
function url() {
  if (!serveur) serveur = createApp().listen(0);
  const adr = serveur.address();
  return `http://127.0.0.1:${typeof adr === 'object' && adr ? adr.port : 0}`;
}

/** Agent sans session du personnel (client de la boutique, visiteur). */
export const agentAnonyme = () => request.agent(url());

export async function agent(login: string) {
  const a = request.agent(url());
  const r = await a.post('/api/auth/login').send({ login, mot_de_passe: 'motdepasse-test' });
  if (r.status !== 200) throw new Error(`login ${login} : ${r.status} ${JSON.stringify(r.body)}`);
  return a;
}

export async function fin() {
  if (serveur) await new Promise((r) => serveur!.close(r));
  serveur = null;
  await closePool();
}

export function dansJours(n: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
