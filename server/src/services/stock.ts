import type { Db } from '../db.js';
import { one, many } from '../db.js';
import { refs } from '../codes.js';
import { badRequest, conflict, notFound, unprocessable } from '../errors.js';
import { journaliser } from '../audit.js';

export type TypeMouvement = 'ENTRÉE' | 'SORTIE' | 'AJUSTEMENT' | 'RETOUR' | 'DESTRUCTION' | 'TRANSFERT';

const SENS: Record<TypeMouvement, -1 | 0 | 1 | null> = {
  ENTRÉE: 1, RETOUR: 1, SORTIE: -1, DESTRUCTION: -1, TRANSFERT: 0, AJUSTEMENT: null,
};

export interface MouvementInput {
  type: TypeMouvement;
  sens?: -1 | 1;
  quantite: number;
  idLot: number;
  idUtilisateur: number;
  motif?: string | null;
  idReception?: number | null;
  idCommande?: number | null;
  idEmplacementSource?: number | null;
  idEmplacementDest?: number | null;
}

/**
 * Seul point d'écriture des quantités de lot : chaque variation produit un mouvement (règle 7).
 * Le lot doit avoir été verrouillé (FOR UPDATE) par l'appelant.
 */
export async function enregistrerMouvement(db: Db, m: MouvementInput) {
  const sens = SENS[m.type] ?? m.sens;
  if (sens == null) throw badRequest('Le sens de l’ajustement est requis');
  if (!Number.isInteger(m.quantite) || m.quantite <= 0) throw badRequest('La quantité doit être un entier positif');

  if (sens !== 0) {
    const lot = await one(db, 'SELECT quantite_disponible, quantite_reservee, statut, date_peremption <= CURRENT_DATE AS perime FROM lot WHERE id_lot = $1', [m.idLot]);
    if (!lot) throw notFound('Lot introuvable');
    const nouvelle = lot.quantite_disponible + sens * m.quantite;
    if (nouvelle < lot.quantite_reservee)
      throw conflict(`Stock insuffisant sur le lot : ${lot.quantite_disponible - lot.quantite_reservee} disponible(s), ${m.quantite} demandé(s)`);
    let statut = lot.statut;
    if (nouvelle === 0 && statut === 'DISPONIBLE') statut = 'ÉPUISÉ';
    if (nouvelle > 0 && statut === 'ÉPUISÉ') statut = lot.perime ? 'PÉRIMÉ' : 'DISPONIBLE';
    await db.query('UPDATE lot SET quantite_disponible = $2, statut = $3 WHERE id_lot = $1', [m.idLot, nouvelle, statut]);
  }

  const ref = await refs.mouvement(db);
  return one(
    db,
    `INSERT INTO mouvement_stock (reference_mouvement, type_mouvement, sens, quantite, motif, id_lot, id_utilisateur,
       id_reception, id_commande, id_emplacement_source, id_emplacement_dest)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [ref, m.type, sens, m.quantite, m.motif ?? null, m.idLot, m.idUtilisateur, m.idReception ?? null,
      m.idCommande ?? null, m.idEmplacementSource ?? null, m.idEmplacementDest ?? null],
  );
}

export async function verrouillerLot(db: Db, idLot: number) {
  const lot = await one(db, 'SELECT * FROM lot WHERE id_lot = $1 FOR UPDATE', [idLot]);
  if (!lot) throw notFound('Lot introuvable');
  return lot;
}

/** Contrôle chaîne du froid : un produit à conserver au froid va dans un emplacement à température contrôlée. */
export async function verifierEmplacement(db: Db, idProduit: number, idEmplacement: number | null) {
  if (idEmplacement == null) return;
  const r = await one(
    db,
    `SELECT e.actif, e.temperature_controlee, p.temperature_max, p.designation
     FROM emplacement e, produit p WHERE e.id_emplacement = $1 AND p.id_produit = $2`,
    [idEmplacement, idProduit],
  );
  if (!r) throw notFound('Emplacement introuvable');
  if (!r.actif) throw unprocessable('Cet emplacement est désactivé');
  if (r.temperature_max != null && r.temperature_max <= 8 && !r.temperature_controlee)
    throw unprocessable(`${r.designation} se conserve à ${r.temperature_max} °C maximum : choisissez un emplacement à température contrôlée`);
}

const STATUTS_MANUELS = ['DISPONIBLE', 'QUARANTAINE', 'BLOQUÉ', 'RAPPELÉ'] as const;
export type StatutManuel = (typeof STATUTS_MANUELS)[number];

export async function changerStatutLot(db: Db, idLot: number, statut: StatutManuel, motif: string, idUtilisateur: number) {
  const lot = await verrouillerLot(db, idLot);
  if (!STATUTS_MANUELS.includes(statut)) throw badRequest('Statut non modifiable manuellement');
  if (lot.statut === statut) return lot;
  if (lot.statut === 'PÉRIMÉ') throw unprocessable('Un lot périmé ne peut plus changer de statut ; il peut seulement être détruit');
  if (lot.statut === 'RAPPELÉ' && statut === 'DISPONIBLE')
    throw unprocessable('Un lot rappelé ne peut pas être remis en vente');
  if (statut === 'DISPONIBLE') {
    const perime = await one(db, 'SELECT $1::date <= CURRENT_DATE AS p', [lot.date_peremption]);
    if (perime.p) throw unprocessable('Ce lot est périmé : il ne peut pas être remis en vente');
    if (lot.quantite_disponible === 0) throw unprocessable('Ce lot est épuisé');
  }
  const maj = await one(db, 'UPDATE lot SET statut = $2 WHERE id_lot = $1 RETURNING *', [idLot, statut]);
  await journaliser(db, idUtilisateur, 'CHANGEMENT_STATUT_LOT', 'lot', idLot, { avant: lot.statut, apres: statut, motif });
  return maj;
}

export async function ajusterLot(db: Db, idLot: number, sens: -1 | 1, quantite: number, motif: string, idUtilisateur: number) {
  await verrouillerLot(db, idLot);
  return enregistrerMouvement(db, { type: 'AJUSTEMENT', sens, quantite, idLot, idUtilisateur, motif });
}

export async function detruireLot(db: Db, idLot: number, quantite: number, motif: string, idUtilisateur: number) {
  await verrouillerLot(db, idLot);
  return enregistrerMouvement(db, { type: 'DESTRUCTION', quantite, idLot, idUtilisateur, motif });
}

export async function transfererLot(db: Db, idLot: number, idEmplacementDest: number, motif: string | null, idUtilisateur: number) {
  const lot = await verrouillerLot(db, idLot);
  if (lot.id_emplacement === idEmplacementDest) throw badRequest('Le lot est déjà à cet emplacement');
  if (lot.quantite_disponible <= 0) throw unprocessable('Aucune quantité à transférer sur ce lot');
  await verifierEmplacement(db, lot.id_produit, idEmplacementDest);
  await db.query('UPDATE lot SET id_emplacement = $2 WHERE id_lot = $1', [idLot, idEmplacementDest]);
  return enregistrerMouvement(db, {
    type: 'TRANSFERT', quantite: lot.quantite_disponible, idLot, idUtilisateur, motif,
    idEmplacementSource: lot.id_emplacement, idEmplacementDest,
  });
}

/** Passe au statut PÉRIMÉ les lots dont la date est atteinte (règle 4). */
export async function marquerLotsPerimes(db: Db): Promise<number> {
  const r = await many(
    db,
    `UPDATE lot SET statut = 'PÉRIMÉ'
     WHERE date_peremption <= CURRENT_DATE AND statut IN ('DISPONIBLE','QUARANTAINE','BLOQUÉ')
     RETURNING id_lot, numero_lot`,
  );
  for (const l of r) await journaliser(db, null, 'PEREMPTION_AUTOMATIQUE', 'lot', l.id_lot, { numero_lot: l.numero_lot });
  return r.length;
}

export async function tracabiliteLot(db: Db, idLot: number) {
  const lot = await one(db, 'SELECT * FROM v_lot WHERE id_lot = $1', [idLot]);
  if (!lot) throw notFound('Lot introuvable');
  const [receptions, mouvements, ventes, journal] = await Promise.all([
    many(db, `SELECT r.id_reception, r.reference_reception, r.date_reception, r.numero_bl, lr.quantite_recue, lr.quantite_refusee,
                     bc.id_bc, bc.reference_bc, f.code_fournisseur, f.raison_sociale
              FROM ligne_reception lr JOIN reception r USING (id_reception)
              JOIN bon_commande bc ON bc.id_bc = r.id_bc JOIN fournisseur f ON f.id_fournisseur = bc.id_fournisseur
              WHERE lr.id_lot = $1 ORDER BY r.date_reception`, [idLot]),
    many(db, `SELECT m.*, u.login, es.code_emplacement AS emplacement_source, ed.code_emplacement AS emplacement_dest
              FROM mouvement_stock m JOIN utilisateur u USING (id_utilisateur)
              LEFT JOIN emplacement es ON es.id_emplacement = m.id_emplacement_source
              LEFT JOIN emplacement ed ON ed.id_emplacement = m.id_emplacement_dest
              WHERE m.id_lot = $1 ORDER BY m.date_mouvement, m.id_mouvement`, [idLot]),
    many(db, `SELECT a.quantite, a.date_affectation, c.id_commande, c.reference_commande, c.statut,
                     cl.code_client, COALESCE(cl.raison_sociale, concat_ws(' ', cl.prenom, cl.nom)) AS client
              FROM affectation_lot a JOIN ligne_commande lc USING (id_ligne)
              JOIN commande c ON c.id_commande = lc.id_commande LEFT JOIN client cl ON cl.id_client = c.id_client
              WHERE a.id_lot = $1 ORDER BY a.date_affectation`, [idLot]),
    many(db, `SELECT j.*, u.login FROM journal_audit j LEFT JOIN utilisateur u USING (id_utilisateur)
              WHERE j.entite = 'lot' AND j.id_entite = $1 ORDER BY j.date_action`, [idLot]),
  ]);
  return { lot, receptions, mouvements, ventes, journal };
}
