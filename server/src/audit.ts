import type { Db } from './db.js';

export async function journaliser(db: Db, idUtilisateur: number | null, action: string, entite: string, idEntite: number | null, details?: unknown) {
  await db.query(
    'INSERT INTO journal_audit (id_utilisateur, action, entite, id_entite, details) VALUES ($1,$2,$3,$4,$5)',
    [idUtilisateur, action, entite, idEntite, details === undefined ? null : JSON.stringify(details)],
  );
}
