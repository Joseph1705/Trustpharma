import type { Db } from '../db.js';
import { one, many } from '../db.js';
import { refs } from '../codes.js';
import { badRequest, conflict, notFound, unprocessable } from '../errors.js';
import { montantLigne, somme } from '../money.js';
import { journaliser } from '../audit.js';
import { enregistrerMouvement, verifierEmplacement } from './stock.js';

export interface LigneBcInput { id_produit: number; quantite_commandee: number; prix_achat?: number | null; remise?: number }
export interface BcInput { id_fournisseur: number; date_livraison_prevue?: string | null; lignes: LigneBcInput[] }

async function preparerLignes(db: Db, idFournisseur: number, lignes: LigneBcInput[]) {
  if (!lignes.length) throw badRequest('Ajoutez au moins une ligne au bon de commande');
  const out = [];
  for (const l of lignes) {
    const p = await one(
      db,
      `SELECT p.actif, p.designation, pf.prix_achat_reference FROM produit p
       LEFT JOIN produit_fournisseur pf ON pf.id_produit = p.id_produit AND pf.id_fournisseur = $2
       WHERE p.id_produit = $1`,
      [l.id_produit, idFournisseur],
    );
    if (!p) throw notFound(`Produit ${l.id_produit} introuvable`);
    if (!p.actif) throw unprocessable(`${p.designation} est désactivé`);
    const prix = l.prix_achat ?? p.prix_achat_reference;
    if (prix == null) throw badRequest(`Indiquez le prix d'achat de ${p.designation} (aucun prix de référence chez ce fournisseur)`);
    const remise = l.remise ?? 0;
    out.push({ ...l, prix_achat: prix, remise, montant_ligne: montantLigne(l.quantite_commandee, prix, remise) });
  }
  return out;
}

async function verifierFournisseur(db: Db, id: number) {
  const f = await one(db, 'SELECT actif FROM fournisseur WHERE id_fournisseur = $1', [id]);
  if (!f) throw notFound('Fournisseur introuvable');
  if (!f.actif) throw unprocessable('Ce fournisseur est désactivé');
}

async function ecrireLignes(db: Db, idBc: number, lignes: Awaited<ReturnType<typeof preparerLignes>>) {
  for (const l of lignes)
    await db.query(
      `INSERT INTO ligne_bon_commande (id_bc, id_produit, quantite_commandee, prix_achat, remise, montant_ligne)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [idBc, l.id_produit, l.quantite_commandee, l.prix_achat, l.remise, l.montant_ligne],
    );
  await db.query('UPDATE bon_commande SET montant_total = $2 WHERE id_bc = $1', [idBc, somme(lignes.map((l) => l.montant_ligne))]);
}

export async function creerBonCommande(db: Db, input: BcInput, idUtilisateur: number) {
  await verifierFournisseur(db, input.id_fournisseur);
  const lignes = await preparerLignes(db, input.id_fournisseur, input.lignes);
  const ref = await refs.achat(db);
  const bc = await one(
    db,
    `INSERT INTO bon_commande (reference_bc, date_livraison_prevue, id_fournisseur, id_createur)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [ref, input.date_livraison_prevue ?? null, input.id_fournisseur, idUtilisateur],
  );
  await ecrireLignes(db, bc.id_bc, lignes);
  return detailBonCommande(db, bc.id_bc);
}

async function verrouillerBc(db: Db, idBc: number) {
  const bc = await one(db, 'SELECT * FROM bon_commande WHERE id_bc = $1 FOR UPDATE', [idBc]);
  if (!bc) throw notFound('Bon de commande introuvable');
  return bc;
}

export async function modifierBonCommande(db: Db, idBc: number, input: BcInput) {
  const bc = await verrouillerBc(db, idBc);
  if (bc.statut !== 'BROUILLON') throw conflict('Seul un bon de commande en brouillon peut être modifié');
  await verifierFournisseur(db, input.id_fournisseur);
  const lignes = await preparerLignes(db, input.id_fournisseur, input.lignes);
  await db.query('DELETE FROM ligne_bon_commande WHERE id_bc = $1', [idBc]);
  await db.query('UPDATE bon_commande SET id_fournisseur = $2, date_livraison_prevue = $3 WHERE id_bc = $1',
    [idBc, input.id_fournisseur, input.date_livraison_prevue ?? null]);
  await ecrireLignes(db, idBc, lignes);
  return detailBonCommande(db, idBc);
}

export async function validerBonCommande(db: Db, idBc: number, idUtilisateur: number) {
  const bc = await verrouillerBc(db, idBc);
  if (bc.statut !== 'BROUILLON') throw conflict(`Ce bon de commande est déjà ${bc.statut.toLowerCase()}`);
  await db.query(`UPDATE bon_commande SET statut = 'VALIDÉ', id_validateur = $2, date_validation = NOW() WHERE id_bc = $1`, [idBc, idUtilisateur]);
  await journaliser(db, idUtilisateur, 'VALIDATION_BC', 'bon_commande', idBc);
  return detailBonCommande(db, idBc);
}

export async function annulerBonCommande(db: Db, idBc: number, motif: string, idUtilisateur: number) {
  const bc = await verrouillerBc(db, idBc);
  if (!['BROUILLON', 'VALIDÉ'].includes(bc.statut)) throw conflict('Un bon de commande déjà réceptionné ne peut pas être annulé');
  await db.query(`UPDATE bon_commande SET statut = 'ANNULÉ' WHERE id_bc = $1`, [idBc]);
  await journaliser(db, idUtilisateur, 'ANNULATION_BC', 'bon_commande', idBc, { motif });
  return detailBonCommande(db, idBc);
}

export async function detailBonCommande(db: Db, idBc: number) {
  const bc = await one(
    db,
    `SELECT bc.*, f.code_fournisseur, f.raison_sociale, uc.login AS createur, uv.login AS validateur
     FROM bon_commande bc JOIN fournisseur f USING (id_fournisseur)
     JOIN utilisateur uc ON uc.id_utilisateur = bc.id_createur
     LEFT JOIN utilisateur uv ON uv.id_utilisateur = bc.id_validateur WHERE bc.id_bc = $1`,
    [idBc],
  );
  if (!bc) throw notFound('Bon de commande introuvable');
  bc.lignes = await many(
    db,
    `SELECT l.*, p.code_produit, p.designation, p.temperature_max,
            COALESCE((SELECT SUM(lr.quantite_recue) FROM ligne_reception lr JOIN reception r USING (id_reception)
                      WHERE lr.id_ligne_bc = l.id_ligne_bc AND r.statut = 'VALIDÉE'), 0)::int AS quantite_recue,
            COALESCE((SELECT SUM(lr.quantite_refusee) FROM ligne_reception lr JOIN reception r USING (id_reception)
                      WHERE lr.id_ligne_bc = l.id_ligne_bc AND r.statut = 'VALIDÉE'), 0)::int AS quantite_refusee
     FROM ligne_bon_commande l JOIN produit p USING (id_produit) WHERE l.id_bc = $1 ORDER BY l.id_ligne_bc`,
    [idBc],
  );
  bc.receptions = await many(db, 'SELECT * FROM reception WHERE id_bc = $1 ORDER BY date_reception', [idBc]);
  return bc;
}

// ---------------------------------------------------------------- Réceptions

export interface LigneReceptionInput {
  id_ligne_bc: number;
  quantite_recue: number;
  quantite_refusee?: number;
  motif_refus?: string | null;
  id_lot?: number | null; // associer à un lot existant
  numero_lot_fabricant?: string | null;
  date_fabrication?: string | null;
  date_peremption?: string | null;
  id_emplacement?: number | null;
  quarantaine?: boolean;
}
export interface ReceptionInput { id_bc: number; numero_bl?: string | null; lignes: LigneReceptionInput[] }

export async function creerReception(db: Db, input: ReceptionInput, idUtilisateur: number) {
  const bc = await verrouillerBc(db, input.id_bc);
  if (!['VALIDÉ', 'PARTIELLEMENT_REÇU'].includes(bc.statut))
    throw conflict(bc.statut === 'BROUILLON' ? 'Validez le bon de commande avant de le réceptionner' : `Bon de commande ${bc.statut.toLowerCase()} : réception impossible`);
  if (!input.lignes.length) throw badRequest('Ajoutez au moins une ligne reçue');

  const lignesBc = new Map<number, any>(
    (await many(db, `SELECT l.*, p.designation FROM ligne_bon_commande l JOIN produit p USING (id_produit) WHERE id_bc = $1`, [bc.id_bc]))
      .map((l) => [l.id_ligne_bc, l]),
  );
  const dejaRecu = new Map<number, number>(
    (await many(db, `SELECT lr.id_ligne_bc, SUM(lr.quantite_recue)::int AS q FROM ligne_reception lr JOIN reception r USING (id_reception)
                     JOIN ligne_bon_commande l USING (id_ligne_bc) WHERE l.id_bc = $1 AND r.statut = 'VALIDÉE' GROUP BY lr.id_ligne_bc`, [bc.id_bc]))
      .map((r) => [r.id_ligne_bc, r.q]),
  );

  const ref = await refs.reception(db);
  const rec = await one(
    db,
    `INSERT INTO reception (reference_reception, numero_bl, id_bc, id_utilisateur) VALUES ($1,$2,$3,$4) RETURNING *`,
    [ref, input.numero_bl ?? null, bc.id_bc, idUtilisateur],
  );
  const aujourdHui = new Date().toISOString().slice(0, 10);

  for (const l of input.lignes) {
    const lbc = lignesBc.get(l.id_ligne_bc);
    if (!lbc) throw badRequest(`La ligne ${l.id_ligne_bc} n'appartient pas à ce bon de commande`);
    const refusee = l.quantite_refusee ?? 0;
    if (l.quantite_recue + refusee <= 0) throw badRequest(`${lbc.designation} : saisissez une quantité reçue ou refusée`);
    const cumul = (dejaRecu.get(l.id_ligne_bc) ?? 0) + l.quantite_recue;
    if (cumul > lbc.quantite_commandee)
      throw unprocessable(`${lbc.designation} : ${cumul} reçus pour ${lbc.quantite_commandee} commandés`);
    dejaRecu.set(l.id_ligne_bc, cumul);
    if (refusee > 0 && !l.motif_refus) throw badRequest(`${lbc.designation} : indiquez le motif du refus`);

    let idLot: number;
    if (l.id_lot) {
      const lot = await one(db, 'SELECT * FROM lot WHERE id_lot = $1 FOR UPDATE', [l.id_lot]);
      if (!lot) throw notFound('Lot introuvable');
      if (lot.id_produit !== lbc.id_produit) throw unprocessable('Ce lot appartient à un autre produit (règle 1)');
      if (['PÉRIMÉ', 'RAPPELÉ'].includes(lot.statut)) throw unprocessable(`Lot ${lot.numero_lot} ${lot.statut.toLowerCase()} : ouvrez un nouveau lot`);
      if (l.quantite_recue > 0)
        await db.query('UPDATE lot SET quantite_initiale = quantite_initiale + $2 WHERE id_lot = $1', [lot.id_lot, l.quantite_recue]);
      idLot = lot.id_lot;
    } else {
      if (!l.date_peremption) throw badRequest(`${lbc.designation} : la date de péremption du lot est obligatoire`);
      if (l.date_peremption <= aujourdHui) throw unprocessable(`${lbc.designation} : lot déjà périmé, refusez-le à la réception`);
      if (l.date_fabrication && l.date_fabrication >= l.date_peremption)
        throw badRequest(`${lbc.designation} : la fabrication doit précéder la péremption`);
      if (l.date_fabrication && l.date_fabrication > aujourdHui) throw badRequest(`${lbc.designation} : date de fabrication dans le futur`);
      await verifierEmplacement(db, lbc.id_produit, l.id_emplacement ?? null);
      const numero = await refs.lot(db, l.date_fabrication ?? aujourdHui);
      const coutUnitaire = Math.round((lbc.montant_ligne / lbc.quantite_commandee) * 100) / 100;
      const statut = l.quantite_recue === 0 ? 'BLOQUÉ' : l.quarantaine ? 'QUARANTAINE' : 'DISPONIBLE';
      const lot = await one(
        db,
        `INSERT INTO lot (numero_lot, numero_lot_fabricant, id_produit, date_fabrication, date_peremption, quantite_initiale,
                          quantite_disponible, prix_achat_unitaire, statut, id_emplacement)
         VALUES ($1,$2,$3,$4,$5,$6,0,$7,$8,$9) RETURNING id_lot`,
        [numero, l.numero_lot_fabricant ?? null, lbc.id_produit, l.date_fabrication ?? null, l.date_peremption,
          l.quantite_recue, coutUnitaire, statut, l.id_emplacement ?? null],
      );
      idLot = lot.id_lot;
    }

    await db.query(
      `INSERT INTO ligne_reception (id_reception, id_ligne_bc, id_lot, quantite_recue, quantite_refusee, motif_refus)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [rec.id_reception, l.id_ligne_bc, idLot, l.quantite_recue, refusee, l.motif_refus ?? null],
    );
    if (l.quantite_recue > 0)
      await enregistrerMouvement(db, {
        type: 'ENTRÉE', quantite: l.quantite_recue, idLot, idUtilisateur, idReception: rec.id_reception,
        motif: `Réception ${ref} — ${bc.reference_bc}`,
      });
  }

  const complet = [...lignesBc.values()].every((l) => (dejaRecu.get(l.id_ligne_bc) ?? 0) >= l.quantite_commandee);
  await db.query('UPDATE bon_commande SET statut = $2 WHERE id_bc = $1', [bc.id_bc, complet ? 'REÇU' : 'PARTIELLEMENT_REÇU']);
  return detailReception(db, rec.id_reception);
}

export async function detailReception(db: Db, idReception: number) {
  const rec = await one(
    db,
    `SELECT r.*, bc.reference_bc, f.code_fournisseur, f.raison_sociale, u.login
     FROM reception r JOIN bon_commande bc USING (id_bc) JOIN fournisseur f USING (id_fournisseur)
     JOIN utilisateur u ON u.id_utilisateur = r.id_utilisateur WHERE r.id_reception = $1`,
    [idReception],
  );
  if (!rec) throw notFound('Réception introuvable');
  rec.lignes = await many(
    db,
    `SELECT lr.*, l.numero_lot, l.numero_lot_fabricant, l.date_peremption, l.statut AS statut_lot, p.code_produit, p.designation,
            e.code_emplacement
     FROM ligne_reception lr JOIN lot l USING (id_lot) JOIN produit p ON p.id_produit = l.id_produit
     LEFT JOIN emplacement e ON e.id_emplacement = l.id_emplacement
     WHERE lr.id_reception = $1 ORDER BY lr.id_ligne_rec`,
    [idReception],
  );
  return rec;
}
