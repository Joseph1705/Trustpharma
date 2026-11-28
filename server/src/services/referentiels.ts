import type { Db } from '../db.js';
import { one } from '../db.js';
import { codeProduitBase, refs, segmentDose, segmentMole, segmentNomFournisseur } from '../codes.js';
import { notFound, unprocessable, badRequest } from '../errors.js';

export interface ProduitInput {
  designation: string;
  dci?: string | null;
  segment_mole?: string | null; // facultatif : 4 lettres imposées (ex. ARLU)
  dosage_mg?: number | null;
  id_categorie: number;
  id_forme: number;
  id_laboratoire?: number | null;
  code_gtin?: string | null;
  numero_amm?: string | null;
  classe_reglementaire?: string | null;
  sur_ordonnance?: boolean;
  temperature_min?: number | null;
  temperature_max?: number | null;
  seuil_min?: number;
  seuil_reappro?: number | null;
  stock_securite?: number | null;
  prix_vente?: number;
}

const CHAMPS_DESCRIPTIFS = [
  'designation', 'dci', 'dosage_mg', 'id_categorie', 'id_forme', 'id_laboratoire', 'code_gtin', 'numero_amm',
  'classe_reglementaire', 'sur_ordonnance', 'temperature_min', 'temperature_max', 'seuil_min', 'seuil_reappro',
  'stock_securite', 'prix_vente', 'actif',
] as const;

/** Création d'un produit : code CAT-MOLE-DOSE-FORME[-VAR] généré et figé (4.2). */
export async function creerProduit(db: Db, p: ProduitInput) {
  const cat = await one(db, 'SELECT code_categorie, actif FROM categorie WHERE id_categorie = $1', [p.id_categorie]);
  if (!cat) throw notFound('Catégorie introuvable');
  if (!cat.actif) throw unprocessable('Cette catégorie est désactivée');
  const forme = await one(db, 'SELECT code_forme FROM forme_pharmaceutique WHERE id_forme = $1', [p.id_forme]);
  if (!forme) throw notFound('Forme introuvable');
  const mole = segmentMole(p.dci || p.designation, p.segment_mole);
  const dose = segmentDose(p.dosage_mg);
  const base = codeProduitBase(cat.code_categorie, mole, dose, forme.code_forme);
  const code = await refs.produit(db, base);
  return one(
    db,
    `INSERT INTO produit (code_produit, code_gtin, designation, dci, segment_mole, dosage_mg, segment_dose, id_categorie, id_forme,
       id_laboratoire, numero_amm, classe_reglementaire, sur_ordonnance, temperature_min, temperature_max, seuil_min, seuil_reappro,
       stock_securite, prix_vente)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
    [code, p.code_gtin ?? null, p.designation, p.dci ?? null, mole, p.dosage_mg ?? 0, dose, p.id_categorie, p.id_forme,
      p.id_laboratoire ?? null, p.numero_amm ?? null, p.classe_reglementaire ?? null, p.sur_ordonnance ?? false,
      p.temperature_min ?? null, p.temperature_max ?? null, p.seuil_min ?? 0, p.seuil_reappro ?? null, p.stock_securite ?? null,
      p.prix_vente ?? 0],
  );
}

/** Modification : uniquement les champs descriptifs ; le code reste figé (règle 13). */
export async function modifierProduit(db: Db, id: number, data: Record<string, unknown>) {
  if ('code_produit' in data || 'segment_mole' in data || 'segment_dose' in data)
    throw badRequest('Le code produit est figé à la création');
  const cols = CHAMPS_DESCRIPTIFS.filter((c) => c in data);
  if (!cols.length) throw badRequest('Aucun champ à modifier');
  const set = cols.map((c, i) => `${c} = $${i + 2}`).join(', ');
  const r = await one(db, `UPDATE produit SET ${set} WHERE id_produit = $1 RETURNING *`, [id, ...cols.map((c) => data[c] ?? null)]);
  if (!r) throw notFound('Produit introuvable');
  return r;
}

export interface FournisseurInput {
  raison_sociale: string;
  segment_nom?: string | null;
  contact?: string | null;
  email?: string | null;
  telephone?: string | null;
  adresse?: string | null;
  delai_livraison_jours?: number | null;
}

export async function creerFournisseur(db: Db, f: FournisseurInput) {
  const seg = segmentNomFournisseur(f.raison_sociale, f.segment_nom);
  const code = await refs.fournisseur(db, seg);
  return one(
    db,
    `INSERT INTO fournisseur (code_fournisseur, raison_sociale, contact, email, telephone, adresse, delai_livraison_jours)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [code, f.raison_sociale, f.contact ?? null, f.email ?? null, f.telephone ?? null, f.adresse ?? null, f.delai_livraison_jours ?? null],
  );
}

export interface ClientInput {
  type_client: 'B2B' | 'B2C';
  nom?: string | null;
  prenom?: string | null;
  raison_sociale?: string | null;
  email?: string | null;
  telephone?: string | null;
  adresse?: string | null;
  numero_agrement?: string | null;
}

export async function creerClient(db: Db, c: ClientInput) {
  if (c.type_client === 'B2B' && !c.raison_sociale) throw badRequest('La raison sociale est obligatoire pour un client professionnel');
  if (c.type_client === 'B2C' && !c.nom) throw badRequest('Le nom est obligatoire pour un client particulier');
  const code = await refs.client(db, c.type_client);
  return one(
    db,
    `INSERT INTO client (code_client, type_client, nom, prenom, raison_sociale, email, telephone, adresse, numero_agrement)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [code, c.type_client, c.nom ?? null, c.prenom ?? null, c.raison_sociale ?? null, c.email ?? null, c.telephone ?? null,
      c.adresse ?? null, c.numero_agrement ?? null],
  );
}
