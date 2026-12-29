import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import type { Db } from '../db.js';
import { one, many } from '../db.js';
import { HttpError, conflict, notFound, unprocessable } from '../errors.js';
import { hashPassword, verifyPassword } from '../auth.js';
import { journaliser } from '../audit.js';
import { creerClient, type ClientInput } from './referentiels.js';
import { annulerVente, apercuFefo, controlesReglementaires, creerVente, detailVente, validerVente } from './ventes.js';

/** Compte technique (désactivé) qui signe les commandes passées sur la boutique. */
export const COMPTE_BOUTIQUE = 'boutique-en-ligne';
export const COOKIE_CLIENT = 'tp_client';
const DUREE_SESSION_CLIENT_S = 60 * 60 * 24 * 14; // 14 jours
const CLASSES_RESERVEES_PRO = ['STUPEFIANT', 'PSYCHOTROPE'];

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      client?: { id: number };
    }
  }
}

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) {
    if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET manquant ou trop court (16 caractères minimum)');
    return 'dev-only-secret-not-for-production';
  }
  return s;
}

// ---------------------------------------------------------------- Session client (distincte de celle du personnel)

export function ouvrirSessionClient(res: Response, idClient: number) {
  // `typ` empêche d'utiliser un jeton client comme jeton du personnel, et inversement.
  const token = jwt.sign({ sub: String(idClient), typ: 'client' }, secret(), { expiresIn: DUREE_SESSION_CLIENT_S });
  res.cookie(COOKIE_CLIENT, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', maxAge: DUREE_SESSION_CLIENT_S * 1000, path: '/',
  });
}

export function fermerSessionClient(res: Response) {
  res.clearCookie(COOKIE_CLIENT, { path: '/' });
}

export function requireClient(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE_CLIENT];
  if (!token) return next(new HttpError(401, 'Connectez-vous à votre compte client'));
  try {
    const p = jwt.verify(token, secret()) as jwt.JwtPayload;
    if (p.typ !== 'client') throw new Error('type de jeton');
    req.client = { id: Number(p.sub) };
    next();
  } catch {
    next(new HttpError(401, 'Session expirée, reconnectez-vous'));
  }
}

// ---------------------------------------------------------------- Limitation des tentatives (connexion, inscription)

const essais = new Map<string, { n: number; jusqua: number }>();
export function limiter(cle: string, max: number, fenetreMs: number) {
  const now = Date.now();
  const e = essais.get(cle);
  if (e && e.jusqua > now && e.n >= max) throw new HttpError(429, 'Trop de tentatives. Réessayez dans quelques minutes.');
  essais.set(cle, { n: e && e.jusqua > now ? e.n + 1 : 1, jusqua: e && e.jusqua > now ? e.jusqua : now + fenetreMs });
  if (essais.size > 10_000) for (const [k, v] of essais) if (v.jusqua < now) essais.delete(k);
}
export const oublierEssais = (cle: string) => essais.delete(cle);

// ---------------------------------------------------------------- Comptes

const CHAMPS_COMPTE = `id_client, code_client, type_client, nom, prenom, raison_sociale, email, telephone, adresse, numero_agrement, agrement_verifie,
  COALESCE(raison_sociale, concat_ws(' ', prenom, nom)) AS libelle`;

export async function compteClient(db: Db, idClient: number) {
  const c = await one(db, `SELECT ${CHAMPS_COMPTE}, compte_actif FROM client WHERE id_client = $1 AND mot_de_passe_hash IS NOT NULL`, [idClient]);
  if (!c || !c.compte_actif) throw new HttpError(401, 'Ce compte n’est plus actif');
  delete c.compte_actif;
  return { ...c, professionnel_agree: c.type_client === 'B2B' && !!c.numero_agrement && c.agrement_verifie };
}

export async function inscrireClient(db: Db, d: ClientInput & { email: string; mot_de_passe: string }) {
  const existe = await one(db, 'SELECT 1 FROM client WHERE lower(email) = lower($1) AND mot_de_passe_hash IS NOT NULL', [d.email]);
  if (existe) throw conflict('Un compte existe déjà avec cet e-mail : connectez-vous');
  const c = await creerClient(db, d);
  // Agrément déclaré en ligne : en attente de vérification par l'équipe.
  await db.query('UPDATE client SET mot_de_passe_hash = $2, date_derniere_connexion = NOW(), agrement_verifie = (numero_agrement IS NULL) WHERE id_client = $1',
    [c!.id_client, await hashPassword(d.mot_de_passe)]);
  await journaliser(db, null, 'INSCRIPTION_BOUTIQUE', 'client', c!.id_client);
  return compteClient(db, c!.id_client);
}

export async function connecterClient(db: Db, email: string, motDePasse: string) {
  const c = await one(db, 'SELECT id_client, mot_de_passe_hash, compte_actif FROM client WHERE lower(email) = lower($1) AND mot_de_passe_hash IS NOT NULL', [email]);
  const ok = c && c.compte_actif && (await verifyPassword(motDePasse, c.mot_de_passe_hash));
  if (!ok) throw new HttpError(401, 'E-mail ou mot de passe incorrect');
  await db.query('UPDATE client SET date_derniere_connexion = NOW() WHERE id_client = $1', [c.id_client]);
  return compteClient(db, c.id_client);
}

export async function modifierCompte(db: Db, idClient: number, d: { nom?: string | null; prenom?: string | null; raison_sociale?: string | null; telephone?: string | null; adresse?: string | null }) {
  const c = await compteClient(db, idClient);
  if (c.type_client === 'B2B' && !d.raison_sociale) throw unprocessable('La raison sociale est obligatoire pour un compte professionnel');
  if (c.type_client === 'B2C' && !d.nom) throw unprocessable('Le nom est obligatoire');
  await db.query('UPDATE client SET nom=$2, prenom=$3, raison_sociale=$4, telephone=$5, adresse=$6 WHERE id_client=$1',
    [idClient, d.nom ?? null, d.prenom ?? null, d.raison_sociale ?? null, d.telephone ?? null, d.adresse ?? null]);
  return compteClient(db, idClient);
}

export async function changerMotDePasse(db: Db, idClient: number, actuel: string, nouveau: string) {
  const c = await one(db, 'SELECT mot_de_passe_hash FROM client WHERE id_client = $1', [idClient]);
  if (!c?.mot_de_passe_hash || !(await verifyPassword(actuel, c.mot_de_passe_hash))) throw unprocessable('Mot de passe actuel incorrect');
  await db.query('UPDATE client SET mot_de_passe_hash = $2 WHERE id_client = $1', [idClient, await hashPassword(nouveau)]);
  return { ok: true };
}

// ---------------------------------------------------------------- Catalogue public

/** Seuls les produits actifs avec un prix sont publiés ; la quantité affichée est plafonnée. */
const SELECT_CATALOGUE = `
  SELECT p.id_produit, p.code_produit, p.designation, p.dci, p.dosage_mg, p.sur_ordonnance, p.prix_vente, p.image_maj,
         p.temperature_max, p.id_categorie, s.categorie, s.code_categorie, f.libelle AS forme, l.nom AS laboratoire,
         upper(COALESCE(p.classe_reglementaire, '')) = ANY($1::text[]) AS reserve_pro,
         s.stock_utilisable > 0 AS disponible, LEAST(s.stock_utilisable, 500)::int AS quantite_max
  FROM produit p JOIN v_stock_produit s USING (id_produit)
  JOIN forme_pharmaceutique f ON f.id_forme = p.id_forme
  LEFT JOIN laboratoire l ON l.id_laboratoire = p.id_laboratoire
  WHERE p.actif AND p.prix_vente > 0`;

export async function catalogue(db: Db, f: { q?: string | null; categorie?: number | null; disponibles?: boolean }) {
  const q = f.q?.trim() ? `%${f.q.trim()}%` : null;
  return many(db, `${SELECT_CATALOGUE}
      AND ($2::text IS NULL OR p.designation ILIKE $2 OR p.dci ILIKE $2 OR p.code_produit ILIKE $2 OR l.nom ILIKE $2)
      AND ($3::bigint IS NULL OR p.id_categorie = $3)
      AND (NOT $4::boolean OR s.stock_utilisable > 0)
    ORDER BY s.stock_utilisable > 0 DESC, p.designation LIMIT 300`,
  [CLASSES_RESERVEES_PRO, q, f.categorie ?? null, !!f.disponibles]);
}

export async function produitCatalogue(db: Db, idProduit: number) {
  const p = await one(db, `${SELECT_CATALOGUE} AND p.id_produit = $2`, [CLASSES_RESERVEES_PRO, idProduit]);
  if (!p) throw notFound('Produit introuvable ou retiré de la vente');
  return p;
}

export const categoriesCatalogue = (db: Db) => many(db, `
  SELECT c.id_categorie, c.code_categorie, c.libelle, COUNT(p.id_produit)::int AS nb_produits
  FROM categorie c JOIN produit p ON p.id_categorie = c.id_categorie AND p.actif AND p.prix_vente > 0
  WHERE c.actif GROUP BY c.id_categorie ORDER BY c.libelle`);

// ---------------------------------------------------------------- Commandes en ligne

export interface CommandeEnLigneInput {
  lignes: { id_produit: number; quantite: number }[];
  adresse_livraison: string;
  telephone_livraison: string;
  mode_paiement_prevu: 'À_LA_LIVRAISON' | 'MOBILE_MONEY' | 'VIREMENT';
  reference_paiement_client?: string | null;
  reference_ordonnance?: string | null;
  prescripteur?: string | null;
  note_client?: string | null;
}

export async function idCompteBoutique(db: Db): Promise<number> {
  const u = await one(db, 'SELECT id_utilisateur FROM utilisateur WHERE login = $1', [COMPTE_BOUTIQUE]);
  if (!u) throw new Error('Compte technique boutique absent : migration 003 non appliquée');
  return u.id_utilisateur;
}

/** Ce que le client voit de sa commande : ni coûts d'achat, ni vendeur, ni emplacements. */
function vueClient(v: any) {
  return {
    id_commande: v.id_commande, reference_commande: v.reference_commande, date_commande: v.date_commande, date_validation: v.date_validation,
    statut: v.statut, canal: v.canal, montant_total: v.montant_total,
    adresse_livraison: v.adresse_livraison, telephone_livraison: v.telephone_livraison, note_client: v.note_client,
    mode_paiement_prevu: v.mode_paiement_prevu, reference_paiement_client: v.reference_paiement_client,
    reference_ordonnance: v.reference_ordonnance, prescripteur: v.prescripteur,
    lignes: v.lignes.map((l: any) => ({
      id_ligne: l.id_ligne, id_produit: l.id_produit, code_produit: l.code_produit, designation: l.designation, quantite: l.quantite,
      prix_unitaire: l.prix_unitaire, remise: l.remise, montant_ligne: l.montant_ligne,
      lots: l.lots.map((x: any) => ({ numero_lot: x.numero_lot, date_peremption: x.date_peremption, quantite: x.quantite })),
    })),
    facture: v.facture && { numero_facture: v.facture.numero_facture, date_facture: v.facture.date_facture, montant_ttc: v.facture.montant_ttc, taux_tva: v.facture.taux_tva, statut: v.facture.statut },
    montant_paye: v.montant_paye, reste_a_payer: v.reste_a_payer,
    livraison: v.livraison && {
      reference: v.livraison.reference, statut: v.livraison.statut, adresse: v.livraison.adresse, livreur: v.livraison.livreur,
      code_confirmation: v.livraison.statut === 'LIVRÉE' ? null : v.livraison.code_confirmation,
      date_expedition: v.livraison.date_expedition, date_livraison: v.livraison.date_livraison, receptionnaire: v.livraison.receptionnaire,
      evenements: v.livraison.evenements.map((e: any) => ({ statut: e.statut, commentaire: e.commentaire, date: e.date_evenement })),
    },
    reclamations: v.reclamations,
  };
}

async function commandeDuClient(db: Db, idClient: number, idCommande: number) {
  const c = await one(db, 'SELECT id_commande FROM commande WHERE id_commande = $1 AND id_client = $2', [idCommande, idClient]);
  if (!c) throw notFound('Commande introuvable');
  return detailVente(db, idCommande);
}

export async function passerCommande(db: Db, idClient: number, d: CommandeEnLigneInput) {
  const client = await compteClient(db, idClient);
  // Regroupe les lignes d'un même produit.
  const qte = new Map<number, number>();
  for (const l of d.lignes) qte.set(l.id_produit, (qte.get(l.id_produit) ?? 0) + l.quantite);

  const produits = [];
  for (const [idProduit, quantite] of qte) {
    const p = await one(db, 'SELECT id_produit, designation, actif, prix_vente, sur_ordonnance, classe_reglementaire FROM produit WHERE id_produit = $1', [idProduit]);
    if (!p || !p.actif || p.prix_vente <= 0) throw unprocessable(`Un produit de votre panier n’est plus en vente`, { id_produit: idProduit });
    const fefo = await apercuFefo(db, idProduit, quantite);
    if (fefo.manquant > 0)
      throw conflict(`Stock insuffisant pour ${p.designation} : ${fefo.disponible} disponible(s)`, { id_produit: idProduit, disponible: fefo.disponible });
    produits.push(p);
  }
  const erreurs = controlesReglementaires(
    { reference_ordonnance: d.reference_ordonnance ?? null, prescripteur: d.prescripteur ?? null },
    { type_client: client.type_client, numero_agrement: client.numero_agrement, agrement_verifie: client.agrement_verifie }, produits,
  );
  if (erreurs.length) throw unprocessable(erreurs[0], { erreurs });

  const idTech = await idCompteBoutique(db);
  const v = await creerVente(db, {
    id_client: idClient, canal: 'EN_LIGNE', reference_ordonnance: d.reference_ordonnance ?? null, prescripteur: d.prescripteur ?? null,
    lignes: [...qte].map(([id_produit, quantite]) => ({ id_produit, quantite })),
  }, idTech);
  const ref = d.mode_paiement_prevu === 'À_LA_LIVRAISON' ? null : d.reference_paiement_client ?? null;
  await db.query(
    `UPDATE commande SET adresse_livraison = $2, telephone_livraison = $3, note_client = $4, mode_paiement_prevu = $5,
       reference_paiement_client = $6::varchar, date_declaration_paiement = CASE WHEN $6::varchar IS NULL THEN NULL ELSE NOW() END
     WHERE id_commande = $1`,
    [v.id_commande, d.adresse_livraison, d.telephone_livraison, d.note_client ?? null, d.mode_paiement_prevu, ref],
  );
  await journaliser(db, idTech, 'COMMANDE_EN_LIGNE', 'commande', v.id_commande, { client: client.code_client });
  // Sans produit sur ordonnance ni produit réservé aux professionnels, rien à contrôler par un vendeur :
  // la commande est confirmée tout de suite (stock réservé FEFO, facture émise).
  const aControler = produits.some((p) => p.sur_ordonnance || CLASSES_RESERVEES_PRO.includes(p.classe_reglementaire));
  if (!aControler) {
    await validerVente(db, v.id_commande, idTech);
    await journaliser(db, idTech, 'COMMANDE_CONFIRMEE_AUTO', 'commande', v.id_commande);
  }
  return vueClient(await detailVente(db, v.id_commande));
}

export const mesCommandes = (db: Db, idClient: number) => many(db, `
  SELECT c.id_commande, c.reference_commande, c.date_commande, c.statut, c.canal, c.montant_total, c.mode_paiement_prevu,
         (SELECT l.statut FROM livraison l WHERE l.id_commande = c.id_commande) AS statut_livraison,
         f.numero_facture, f.montant_ttc,
         (SELECT COUNT(*)::int FROM ligne_commande lc WHERE lc.id_commande = c.id_commande) AS nb_lignes
  FROM commande c LEFT JOIN facture f ON f.id_commande = c.id_commande
  WHERE c.id_client = $1 ORDER BY c.date_commande DESC LIMIT 200`, [idClient]);

export async function maCommande(db: Db, idClient: number, idCommande: number) {
  return vueClient(await commandeDuClient(db, idClient, idCommande));
}

export async function annulerMaCommande(db: Db, idClient: number, idCommande: number) {
  const v = await commandeDuClient(db, idClient, idCommande);
  if (v.statut !== 'BROUILLON') throw conflict('Cette commande est déjà confirmée : contactez-nous pour l’annuler');
  await annulerVente(db, idCommande, 'Annulée par le client sur la boutique', await idCompteBoutique(db));
  return maCommande(db, idClient, idCommande);
}

/** Le client signale un paiement Mobile Money ou un virement ; un vendeur le vérifie puis l'enregistre. */
export async function declarerPaiement(db: Db, idClient: number, idCommande: number, mode: 'MOBILE_MONEY' | 'VIREMENT', reference: string) {
  const v = await commandeDuClient(db, idClient, idCommande);
  if (['ANNULÉE', 'PAYÉE'].includes(v.statut)) throw conflict(`Cette commande est ${v.statut === 'PAYÉE' ? 'déjà payée' : 'annulée'}`);
  await db.query(
    `UPDATE commande SET mode_paiement_prevu = $2, reference_paiement_client = $3, date_declaration_paiement = NOW() WHERE id_commande = $1`,
    [idCommande, mode, reference],
  );
  await journaliser(db, await idCompteBoutique(db), 'DECLARATION_PAIEMENT_EN_LIGNE', 'commande', idCommande, { mode, reference });
  return maCommande(db, idClient, idCommande);
}
