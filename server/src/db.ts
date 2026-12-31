import pg from 'pg';

// NUMERIC et BIGINT arrivent en chaînes : on les convertit pour l'API (montants < 2^53).
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
// DATE : on garde la chaîne AAAA-MM-JJ (pas de décalage de fuseau).
pg.types.setTypeParser(1082, (v) => v);

export type Db = pg.Pool | pg.PoolClient;

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL manquant');
    pool = new pg.Pool({ connectionString, max: 10 });
    // Sans écouteur, la coupure d'une connexion inactive (base en veille) arrêterait l'API.
    pool.on('error', (e) => console.error('Connexion PostgreSQL interrompue :', e.message));
  }
  return pool;
}

export function setPool(p: pg.Pool | null) {
  pool = p;
}

export async function closePool() {
  if (pool) await pool.end();
  pool = null;
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function one<T = any>(db: Db, sql: string, params: unknown[] = []): Promise<T | null> {
  const r = await db.query(sql, params);
  return (r.rows[0] as T) ?? null;
}

export async function many<T = any>(db: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await db.query(sql, params);
  return r.rows as T[];
}
