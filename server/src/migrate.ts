import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { getPool, closePool } from './db.js';

const sqlDir = join(dirname(fileURLToPath(import.meta.url)), 'sql');

export async function migrate(pool: pg.Pool = getPool()) {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migration (nom TEXT PRIMARY KEY, appliquee_le TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  const done = new Set((await pool.query('SELECT nom FROM schema_migration')).rows.map((r) => r.nom));
  for (const file of readdirSync(sqlDir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(readFileSync(join(sqlDir, file), 'utf8'));
      await client.query('INSERT INTO schema_migration (nom) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`migration appliquée : ${file}`);
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  migrate().then(closePool).catch((e) => { console.error(e); process.exit(1); });
}
