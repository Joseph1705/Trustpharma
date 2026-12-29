import { Router } from 'express';
import { z } from 'zod';
import { getPool, one, many, tx } from '../db.js';
import { requireAuth, requireRole, uid, cantonnerLivreur, masquerCouts, livreurSeul } from '../auth.js';
import { notFound, unprocessable } from '../errors.js';
import { parse, texte, texteOpt, idParam, montant, dateIso } from '../validate.js';
import * as achats from '../services/achats.js';
import * as stock from '../services/stock.js';
import * as ventes from '../services/ventes.js';
import * as livraisons from '../services/livraisons.js';
import { tableauDeBord } from '../services/dashboard.js';
import { journaliser } from '../audit.js';
import { analyseStock, HYPOTHESES_DEFAUT } from '../services/analyse.js';
import { etiquetteLotPdf, factureVentePdf } from '../pdf.js';

export const operationsRouter = Router();
operationsRouter.use(requireAuth, cantonnerLivreur, masquerCouts);

const qte = z.coerce.number().int().positive();
const motif = texte(500);
const recherche = (q: unknown) => (typeof q === 'string' && q.trim() ? `%${q.trim()}%` : null);
const statutQ = (s: unknown) => (typeof s === 'string' && s ? s : null);

// ---------------------------------------------------------------- Tableau de bord

operationsRouter.get('/dashboard', async (req, res) => {
  const au = typeof req.query.au === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.au) ? req.query.au : new Date().toISOString().slice(0, 10);
  const defDu = new Date(`${au}T00:00:00Z`);
  defDu.setUTCDate(defDu.getUTCDate() - 29);
  const du = typeof req.query.du === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.du) ? req.query.du : defDu.toISOString().slice(0, 10);
  if (du > au) throw unprocessable('La date de début doit précéder la date de fin');
  res.json(await tableauDeBord(getPool(), du, au));
});

// ---------------------------------------------------------------- Recherche par code (scan)

operationsRouter.get('/recherche/:code', async (req, res) => {
  const code = String(req.params.code).trim().toUpperCase();
  const r = await one(getPool(), `
    SELECT * FROM (
      SELECT 1 AS o, 'lot' AS type, id_lot AS id FROM lot WHERE numero_lot = $1 OR upper(numero_lot_fabricant) = $1
      UNION ALL SELECT 2, 'produit', id_produit FROM produit WHERE code_produit = $1 OR code_gtin = $1
      UNION ALL SELECT 3, 'vente', id_commande FROM commande WHERE reference_commande = $1
      UNION ALL SELECT 3, 'vente', id_commande FROM facture WHERE numero_facture = $1
      UNION ALL SELECT 4, 'achat', id_bc FROM bon_commande WHERE reference_bc = $1
      UNION ALL SELECT 5, 'reception', id_reception FROM reception WHERE reference_reception = $1
      UNION ALL SELECT 6, 'client', id_client FROM client WHERE code_client = $1
      UNION ALL SELECT 7, 'fournisseur', id_fournisseur FROM fournisseur WHERE code_fournisseur = $1
    ) x ORDER BY o LIMIT 1`, [code]);
  if (!r) throw notFound(`Aucun lot, produit, vente, achat, client ou fournisseur ne porte le code ${code}`);
  res.json({ type: r.type, id: r.id });
});

// ---------------------------------------------------------------- Achats

const bcSchema = z.object({
  id_fournisseur: z.coerce.number().int().positive(),
  date_livraison_prevue: dateIso.optional().nullable().or(z.literal('').transform(() => null)),
  lignes: z.array(z.object({
    id_produit: z.coerce.number().int().positive(),
    quantite_commandee: qte,
    prix_achat: montant.optional().nullable(),
    remise: montant.optional(),
  })).min(1, 'Ajoutez au moins une ligne'),
});

operationsRouter.get('/achats', async (req, res) => {
  res.json(await many(getPool(), `
    SELECT bc.*, f.code_fournisseur, f.raison_sociale, (SELECT COUNT(*)::int FROM ligne_bon_commande l WHERE l.id_bc = bc.id_bc) AS nb_lignes
    FROM bon_commande bc JOIN fournisseur f USING (id_fournisseur)
    WHERE ($1::text IS NULL OR bc.reference_bc ILIKE $1 OR f.raison_sociale ILIKE $1) AND ($2::text IS NULL OR bc.statut = $2)
    ORDER BY bc.date_bc DESC, bc.id_bc DESC LIMIT 300`, [recherche(req.query.q), statutQ(req.query.statut)]));
});
operationsRouter.get('/achats/:id', async (req, res) => res.json(await achats.detailBonCommande(getPool(), idParam(req.params.id))));
operationsRouter.post('/achats', requireRole('RESPONSABLE_ACHATS'), async (req, res) => {
  const d = parse(bcSchema, req.body);
  res.status(201).json(await tx((c) => achats.creerBonCommande(c, d, uid(req))));
});
operationsRouter.put('/achats/:id', requireRole('RESPONSABLE_ACHATS'), async (req, res) => {
  const d = parse(bcSchema, req.body);
  res.json(await tx((c) => achats.modifierBonCommande(c, idParam(req.params.id), d)));
});
operationsRouter.post('/achats/:id/valider', requireRole('RESPONSABLE_ACHATS', 'RESPONSABLE'), async (req, res) => {
  res.json(await tx((c) => achats.validerBonCommande(c, idParam(req.params.id), uid(req))));
});
operationsRouter.post('/achats/:id/annuler', requireRole('RESPONSABLE_ACHATS', 'RESPONSABLE'), async (req, res) => {
  const d = parse(z.object({ motif }), req.body);
  res.json(await tx((c) => achats.annulerBonCommande(c, idParam(req.params.id), d.motif, uid(req))));
});

// ---------------------------------------------------------------- Réceptions

const receptionSchema = z.object({
  id_bc: z.coerce.number().int().positive(),
  numero_bl: texteOpt(100),
  lignes: z.array(z.object({
    id_ligne_bc: z.coerce.number().int().positive(),
    quantite_recue: z.coerce.number().int().min(0),
    quantite_refusee: z.coerce.number().int().min(0).optional(),
    motif_refus: texteOpt(500),
    id_lot: z.coerce.number().int().positive().optional().nullable(),
    numero_lot_fabricant: texteOpt(50),
    date_fabrication: dateIso.optional().nullable().or(z.literal('').transform(() => null)),
    date_peremption: dateIso.optional().nullable().or(z.literal('').transform(() => null)),
    id_emplacement: z.coerce.number().int().positive().optional().nullable(),
    quarantaine: z.boolean().optional(),
  })).min(1, 'Ajoutez au moins une ligne reçue'),
});

operationsRouter.get('/receptions', async (req, res) => {
  res.json(await many(getPool(), `
    SELECT r.*, bc.reference_bc, f.raison_sociale, u.login,
      (SELECT COALESCE(SUM(quantite_recue),0)::int FROM ligne_reception WHERE id_reception = r.id_reception) AS unites_recues,
      (SELECT COALESCE(SUM(quantite_refusee),0)::int FROM ligne_reception WHERE id_reception = r.id_reception) AS unites_refusees,
      (SELECT COUNT(DISTINCT id_lot)::int FROM ligne_reception WHERE id_reception = r.id_reception) AS nb_lots
    FROM reception r JOIN bon_commande bc USING (id_bc) JOIN fournisseur f USING (id_fournisseur) JOIN utilisateur u ON u.id_utilisateur = r.id_utilisateur
    WHERE ($1::text IS NULL OR r.reference_reception ILIKE $1 OR bc.reference_bc ILIKE $1 OR f.raison_sociale ILIKE $1 OR r.numero_bl ILIKE $1)
    ORDER BY r.date_reception DESC LIMIT 300`, [recherche(req.query.q)]));
});
operationsRouter.get('/receptions/:id', async (req, res) => res.json(await achats.detailReception(getPool(), idParam(req.params.id))));
operationsRouter.post('/receptions', requireRole('MAGASINIER'), async (req, res) => {
  const d = parse(receptionSchema, req.body);
  res.status(201).json(await tx((c) => achats.creerReception(c, d, uid(req))));
});

// ---------------------------------------------------------------- Lots et stock

operationsRouter.get('/lots', async (req, res) => {
  const etat = statutQ(req.query.etat);
  res.json(await many(getPool(), `
    SELECT * FROM v_lot
    WHERE ($1::text IS NULL OR numero_lot ILIKE $1 OR numero_lot_fabricant ILIKE $1 OR code_produit ILIKE $1 OR designation ILIKE $1)
      AND ($2::text IS NULL OR statut = $2)
      AND ($3::bigint IS NULL OR id_produit = $3)
      AND ($4::text IS NULL
        OR ($4 = 'en_stock' AND quantite_disponible > 0)
        OR ($4 = 'utilisable' AND utilisable)
        OR ($4 = 'alerte' AND quantite_disponible > 0 AND jours_avant_peremption <= (SELECT valeur::int FROM parametre WHERE cle = 'jours_alerte_peremption')))
    ORDER BY date_peremption, numero_lot LIMIT 500`,
  [recherche(req.query.q), statutQ(req.query.statut), req.query.produit ? Number(req.query.produit) : null, etat]));
});

operationsRouter.get('/lots/scan/:code', async (req, res) => {
  const code = String(req.params.code).trim().toUpperCase();
  const l = await one(getPool(), 'SELECT id_lot FROM lot WHERE numero_lot = $1 OR upper(numero_lot_fabricant) = $1 ORDER BY id_lot LIMIT 1', [code]);
  if (!l) throw notFound(`Aucun lot ne correspond à ${code}`);
  res.json(l);
});

operationsRouter.get('/lots/:id', async (req, res) => res.json(await stock.tracabiliteLot(getPool(), idParam(req.params.id))));
operationsRouter.get('/lots/:id/etiquette.pdf', async (req, res) => {
  const lot = await one(getPool(), 'SELECT * FROM v_lot WHERE id_lot = $1', [idParam(req.params.id)]);
  if (!lot) throw notFound('Lot introuvable');
  await etiquetteLotPdf(res, lot);
});

operationsRouter.post('/lots/:id/statut', requireRole('MAGASINIER', 'RESPONSABLE'), async (req, res) => {
  const d = parse(z.object({ statut: z.enum(['DISPONIBLE', 'QUARANTAINE', 'BLOQUÉ', 'RAPPELÉ']), motif }), req.body);
  res.json(await tx((c) => stock.changerStatutLot(c, idParam(req.params.id), d.statut, d.motif, uid(req))));
});
operationsRouter.post('/lots/:id/ajustement', requireRole('MAGASINIER'), async (req, res) => {
  const d = parse(z.object({ sens: z.union([z.literal(1), z.literal(-1)]), quantite: qte, motif }), req.body);
  res.json(await tx((c) => stock.ajusterLot(c, idParam(req.params.id), d.sens, d.quantite, d.motif, uid(req))));
});
operationsRouter.post('/lots/:id/destruction', requireRole('MAGASINIER'), async (req, res) => {
  const d = parse(z.object({ quantite: qte, motif }), req.body);
  res.json(await tx((c) => stock.detruireLot(c, idParam(req.params.id), d.quantite, d.motif, uid(req))));
});
operationsRouter.post('/lots/:id/transfert', requireRole('MAGASINIER'), async (req, res) => {
  const d = parse(z.object({ id_emplacement: z.coerce.number().int().positive(), motif: texteOpt(500) }), req.body);
  res.json(await tx((c) => stock.transfererLot(c, idParam(req.params.id), d.id_emplacement, d.motif, uid(req))));
});

operationsRouter.get('/mouvements', async (req, res) => {
  res.json(await many(getPool(), `
    SELECT m.*, l.numero_lot, p.code_produit, p.designation, u.login, r.reference_reception, c.reference_commande
    FROM mouvement_stock m JOIN lot l USING (id_lot) JOIN produit p ON p.id_produit = l.id_produit
    JOIN utilisateur u ON u.id_utilisateur = m.id_utilisateur
    LEFT JOIN reception r ON r.id_reception = m.id_reception LEFT JOIN commande c ON c.id_commande = m.id_commande
    WHERE ($1::text IS NULL OR m.type_mouvement = $1)
      AND ($2::text IS NULL OR m.reference_mouvement ILIKE $2 OR l.numero_lot ILIKE $2 OR p.designation ILIKE $2 OR p.code_produit ILIKE $2)
    ORDER BY m.date_mouvement DESC, m.id_mouvement DESC LIMIT 300`, [statutQ(req.query.type), recherche(req.query.q)]));
});

// ---------------------------------------------------------------- Ventes

const venteSchema = z.object({
  id_client: z.coerce.number().int().positive().optional().nullable(),
  canal: z.enum(['MAGASIN', 'TELEPHONE', 'EMAIL', 'LIVRAISON', 'EN_LIGNE']).optional(),
  reference_ordonnance: texteOpt(100),
  prescripteur: texteOpt(150),
  lignes: z.array(z.object({ id_produit: z.coerce.number().int().positive(), quantite: qte, remise: montant.optional() })).min(1, 'Ajoutez au moins un produit'),
});

operationsRouter.get('/ventes', async (req, res) => {
  res.json(await many(getPool(), `
    SELECT c.*, u.login AS vendeur, cl.code_client, COALESCE(cl.raison_sociale, NULLIF(concat_ws(' ', cl.prenom, cl.nom), ''), 'Client comptoir') AS client,
           f.numero_facture, f.montant_ttc,
           COALESCE((SELECT SUM(montant) FROM paiement p WHERE p.id_facture = f.id_facture AND p.statut = 'VALIDÉ'), 0) AS montant_paye
    FROM commande c JOIN utilisateur u ON u.id_utilisateur = c.id_vendeur LEFT JOIN client cl USING (id_client)
    LEFT JOIN facture f ON f.id_commande = c.id_commande
    WHERE ($1::text IS NULL OR c.reference_commande ILIKE $1 OR cl.raison_sociale ILIKE $1 OR cl.nom ILIKE $1 OR cl.code_client ILIKE $1 OR f.numero_facture ILIKE $1)
      AND ($2::text IS NULL OR c.statut = $2)
      AND ($3::text IS NULL OR c.canal = $3)
    ORDER BY c.date_commande DESC, c.id_commande DESC LIMIT 300`, [recherche(req.query.q), statutQ(req.query.statut), statutQ(req.query.canal)]));
});
/**
 * Pastilles du back office, chacune pour le rôle qui peut agir :
 * commandes en ligne à confirmer (vendeur, responsable), agréments à vérifier (responsable).
 */
/** Ventes à livrer (boutique en ligne ou canal livraison) pour lesquelles le magasinier n'a pas encore préparé de colis. */
const SQL_A_PREPARER = `
  FROM commande c LEFT JOIN client cl USING (id_client)
  WHERE c.canal IN ('EN_LIGNE', 'LIVRAISON') AND c.statut IN ('VALIDÉE', 'PARTIELLEMENT_PAYÉE', 'PAYÉE')
    AND NOT EXISTS (SELECT 1 FROM livraison l WHERE l.id_commande = c.id_commande)
    -- Les ventes antérieures au module de livraison n'ont jamais eu de colis à préparer.
    AND c.date_commande >= COALESCE((SELECT appliquee_le FROM schema_migration WHERE nom = '005_livraisons_reclamations.sql'), '-infinity')`;

type Tache = { cle: string; lien: string; n: number; libelle: string };
/** Ce que chaque profil a à faire maintenant : une pastille par entrée du menu, et une alerte quand le nombre augmente. */
async function tachesDe(u: NonNullable<Express.Request['user']>): Promise<Tache[]> {
  const db = getPool();
  const a = (...roles: string[]) => u.roles.includes('ADMINISTRATEUR') || roles.some((x) => u.roles.includes(x as any));
  const n = async (sql: string, params: unknown[] = []) => (await one<{ n: number }>(db, `SELECT COUNT(*)::int AS n ${sql}`, params))!.n;
  const t: Tache[] = [];
  const ajouter = (cle: string, lien: string, nb: number, libelle: (k: number) => string) => { if (nb > 0) t.push({ cle, lien, n: nb, libelle: libelle(nb) }); };
  if (livreurSeul(u)) {
    ajouter('livraisons_confiees', '/livraisons', await n(`FROM livraison WHERE statut = 'EXPÉDIÉE' AND id_livreur = $1`, [u.id]),
      (k) => `${k} colis à livrer`);
    return t;
  }
  if (a('VENDEUR', 'RESPONSABLE'))
    ajouter('commandes_en_ligne', '/ventes?canal=EN_LIGNE&statut=BROUILLON', await n(`FROM commande WHERE canal = 'EN_LIGNE' AND statut = 'BROUILLON'`),
      (k) => `${k} commande(s) en ligne avec ordonnance à confirmer`);
  if (a('MAGASINIER')) {
    const prep = await n(SQL_A_PREPARER);
    const enCours = await n(`FROM livraison WHERE statut IN ('EN_PRÉPARATION', 'ÉCHEC')`);
    ajouter('livraisons_a_preparer', '/livraisons', prep + enCours, () =>
      [prep && `${prep} colis à préparer`, enCours && `${enCours} à remettre à un livreur`].filter(Boolean).join(' · '));
  }
  if (a('COMPTABLE')) {
    const decl = await n(`FROM commande c JOIN facture f ON f.id_commande = c.id_commande
      WHERE c.reference_paiement_client IS NOT NULL AND f.statut IN ('ÉMISE', 'PARTIELLEMENT_PAYÉE')`);
    const rem = await n(`FROM livraison WHERE montant_encaisse IS NOT NULL AND id_paiement_remise IS NULL`);
    ajouter('paiements', '/paiements', decl + rem, () =>
      [decl && `${decl} paiement(s) déclaré(s) à vérifier`, rem && `${rem} encaissement(s) à recevoir des livreurs`].filter(Boolean).join(' · '));
  }
  if (a('RESPONSABLE')) {
    ajouter('reclamations', '/reclamations', await n(`FROM reclamation WHERE statut = 'OUVERTE'`), (k) => `${k} réclamation(s) à trancher`);
    ajouter('agrements', '/clients', await n(`FROM client WHERE numero_agrement IS NOT NULL AND NOT agrement_verifie AND compte_actif`),
      (k) => `${k} agrément(s) à vérifier`);
  }
  if (a('RESPONSABLE_ACHATS'))
    ajouter('sous_seuil', '/produits', await n(`FROM v_stock_produit WHERE actif AND stock_utilisable <= GREATEST(seuil_min, COALESCE(seuil_reappro, 0))`),
      (k) => `${k} produit(s) sous le seuil, à commander`);
  return t;
}

/** Ventes à livrer sans colis préparé : la file de travail du magasinier. */
operationsRouter.get('/livraisons/a-preparer', requireRole('MAGASINIER'), async (_req, res) => {
  res.json(await many(getPool(), `
    SELECT c.id_commande, c.reference_commande, c.date_commande, c.canal, c.statut, c.adresse_livraison, c.mode_paiement_prevu,
           COALESCE(cl.raison_sociale, NULLIF(concat_ws(' ', cl.prenom, cl.nom), ''), 'Client') AS client,
           (SELECT COALESCE(SUM(quantite), 0)::int FROM ligne_commande lc WHERE lc.id_commande = c.id_commande) AS nb_unites
    ${SQL_A_PREPARER} ORDER BY c.date_commande`));
});

operationsRouter.get('/notifications', async (req, res) => {
  const r0 = req.user!.roles;
  const pour = (...roles: string[]) => r0.includes('ADMINISTRATEUR') || roles.some((x) => r0.includes(x as any));
  const agrements = pour('RESPONSABLE')
    ? await one<{ a_verifier: number }>(getPool(), `SELECT COUNT(*)::int AS a_verifier FROM client
        WHERE numero_agrement IS NOT NULL AND NOT agrement_verifie AND compte_actif`)
    : null;
  const paiements = pour('COMPTABLE')
    ? await one<{ a_verifier: number; a_remettre?: number }>(getPool(), `SELECT COUNT(*)::int AS a_verifier FROM commande c JOIN facture f ON f.id_commande = c.id_commande
        WHERE c.reference_paiement_client IS NOT NULL AND f.statut IN ('ÉMISE', 'PARTIELLEMENT_PAYÉE')`)
    : null;
  if (paiements) paiements.a_remettre = (await one<{ n: number }>(getPool(), `SELECT COUNT(*)::int AS n FROM livraison
      WHERE montant_encaisse IS NOT NULL AND id_paiement_remise IS NULL`))!.n;
  const taches = await tachesDe(req.user!);
  if (!pour('VENDEUR', 'RESPONSABLE')) return res.json({ commandes_en_ligne: null, agrements, paiements, taches });
  const r = await one<{ a_confirmer: number; derniere: any }>(getPool(), `
    SELECT COUNT(*)::int AS a_confirmer,
           (SELECT json_build_object('id_commande', c2.id_commande, 'reference_commande', c2.reference_commande, 'date_commande', c2.date_commande,
                     'client', COALESCE(cl.raison_sociale, NULLIF(concat_ws(' ', cl.prenom, cl.nom), ''), 'Client'))
              FROM commande c2 LEFT JOIN client cl USING (id_client)
             WHERE c2.canal = 'EN_LIGNE' AND c2.statut = 'BROUILLON'
             ORDER BY c2.id_commande DESC LIMIT 1) AS derniere
    FROM commande c WHERE c.canal = 'EN_LIGNE' AND c.statut = 'BROUILLON'`);
  res.json({ commandes_en_ligne: r, agrements, paiements, taches });
});
operationsRouter.get('/ventes/fefo', async (req, res) => {
  const d = parse(z.object({ produit: z.coerce.number().int().positive(), quantite: qte }), req.query);
  res.json(await ventes.apercuFefo(getPool(), d.produit, d.quantite));
});
operationsRouter.get('/ventes/:id', async (req, res) => res.json(await ventes.detailVente(getPool(), idParam(req.params.id))));
operationsRouter.post('/ventes', requireRole('VENDEUR'), async (req, res) => {
  const d = parse(venteSchema, req.body);
  res.status(201).json(await tx((c) => ventes.creerVente(c, d, uid(req))));
});
operationsRouter.put('/ventes/:id', requireRole('VENDEUR'), async (req, res) => {
  const d = parse(venteSchema, req.body);
  res.json(await tx((c) => ventes.modifierVente(c, idParam(req.params.id), d)));
});
operationsRouter.post('/ventes/:id/valider', requireRole('VENDEUR'), async (req, res) => {
  res.json(await tx((c) => ventes.validerVente(c, idParam(req.params.id), uid(req))));
});
operationsRouter.post('/ventes/:id/annuler', requireRole('VENDEUR', 'RESPONSABLE'), async (req, res) => {
  const d = parse(z.object({ motif }), req.body);
  res.json(await tx((c) => ventes.annulerVente(c, idParam(req.params.id), d.motif, uid(req))));
});
operationsRouter.get('/ventes/:id/facture.pdf', async (req, res) => {
  const v = await ventes.detailVente(getPool(), idParam(req.params.id));
  if (!v.facture) throw notFound('Validez la vente pour générer sa facture');
  const devise = (await one(getPool(), `SELECT valeur FROM parametre WHERE cle = 'devise'`))?.valeur ?? 'CDF';
  await factureVentePdf(res, v, devise);
});

// ---------------------------------------------------------------- Paiements

operationsRouter.get('/paiements', async (req, res) => {
  res.json(await many(getPool(), `
    SELECT p.*, f.numero_facture, c.id_commande, c.reference_commande, u.login,
           COALESCE(cl.raison_sociale, NULLIF(concat_ws(' ', cl.prenom, cl.nom), ''), 'Client comptoir') AS client
    FROM paiement p JOIN facture f USING (id_facture) JOIN commande c ON c.id_commande = f.id_commande
    JOIN utilisateur u ON u.id_utilisateur = p.id_utilisateur LEFT JOIN client cl ON cl.id_client = c.id_client
    WHERE ($1::text IS NULL OR p.mode = $1)
      AND ($2::text IS NULL OR p.reference_paiement ILIKE $2 OR f.numero_facture ILIKE $2 OR c.reference_commande ILIKE $2 OR p.reference_externe ILIKE $2)
    ORDER BY p.date_paiement DESC LIMIT 300`, [statutQ(req.query.mode), recherche(req.query.q)]));
});
// Séparation des tâches : le vendeur vend, le comptable encaisse après contrôle (Mobile Money, virement…).
operationsRouter.post('/paiements', requireRole('COMPTABLE'), async (req, res) => {
  const d = parse(z.object({
    id_facture: z.coerce.number().int().positive(),
    montant: montant.refine((v) => v > 0, 'doit être positif'),
    mode: z.enum(['ESPÈCES', 'MOBILE_MONEY', 'VIREMENT', 'CARTE', 'AUTRE']),
    reference_externe: texteOpt(100),
  }), req.body);
  res.status(201).json(await tx((c) => ventes.enregistrerPaiement(c, d, uid(req))));
});
// Paiements déclarés par les clients de la boutique (Mobile Money, virement), en attente du contrôle du comptable.
const SQL_DECLARES = `
  SELECT c.id_commande, c.reference_commande, c.mode_paiement_prevu AS mode, c.reference_paiement_client AS reference,
         c.date_declaration_paiement, f.id_facture, f.numero_facture, f.montant_ttc,
         f.montant_ttc - COALESCE((SELECT SUM(p.montant) FROM paiement p WHERE p.id_facture = f.id_facture AND p.statut = 'VALIDÉ'), 0) AS reste,
         COALESCE(cl.raison_sociale, NULLIF(concat_ws(' ', cl.prenom, cl.nom), ''), 'Client') AS client
  FROM commande c JOIN facture f ON f.id_commande = c.id_commande LEFT JOIN client cl ON cl.id_client = c.id_client
  WHERE c.reference_paiement_client IS NOT NULL AND f.statut IN ('ÉMISE', 'PARTIELLEMENT_PAYÉE')`;
operationsRouter.get('/paiements/declares', requireRole('COMPTABLE'), async (_req, res) => {
  res.json(await many(getPool(), `${SQL_DECLARES} ORDER BY c.date_declaration_paiement`));
});
// La référence ne correspond à aucun encaissement : on l'efface, le client pourra en saisir une autre.
operationsRouter.post('/paiements/declares/:id/rejeter', requireRole('COMPTABLE'), async (req, res) => {
  const d = parse(z.object({ motif }), req.body);
  const id = idParam(req.params.id);
  await tx(async (c) => {
    const r = await one(c, `UPDATE commande SET reference_paiement_client = NULL, date_declaration_paiement = NULL
      WHERE id_commande = $1 AND reference_paiement_client IS NOT NULL RETURNING reference_paiement_client`, [id]);
    if (!r) throw notFound('Aucun paiement déclaré sur cette commande');
    await journaliser(c, uid(req), 'PAIEMENT_DECLARE_REJETE', 'commande', id, { motif: d.motif });
  });
  res.json({ ok: true });
});
// Argent encaissé par les livreurs (paiement à la livraison) : le comptable confirme à la remise.
operationsRouter.get('/encaissements-livreurs', requireRole('COMPTABLE'), async (_req, res) => {
  res.json(await ventes.aRemettreParLivreurs(getPool()));
});
operationsRouter.post('/encaissements-livreurs/:id/confirmer', requireRole('COMPTABLE'), async (req, res) => {
  const d = parse(z.object({ montant: montant.refine((v) => v > 0, 'doit être positif').optional().nullable() }), req.body ?? {});
  res.status(201).json(await tx((c) => ventes.confirmerRemiseLivreur(c, idParam(req.params.id), d.montant ?? null, uid(req))));
});
// Correction d'un paiement saisi par erreur : réservée au responsable, motif obligatoire, tracée.
operationsRouter.post('/paiements/:id/annuler', requireRole('RESPONSABLE'), async (req, res) => {
  const d = parse(z.object({ motif }), req.body);
  res.json(await tx((c) => ventes.annulerPaiement(c, idParam(req.params.id), d.motif, uid(req))));
});

// ---------------------------------------------------------------- Livraisons

// Un livreur ne voit que les livraisons qui lui sont confiées.
operationsRouter.get('/livraisons', async (req, res) =>
  res.json(await livraisons.listeLivraisons(getPool(), statutQ(req.query.statut), livreurSeul(req.user) ? uid(req) : null)));
/** Comptes livreurs actifs, pour choisir à qui confier un colis. */
operationsRouter.get('/livreurs', requireRole('MAGASINIER'), async (_req, res) => {
  res.json(await many(getPool(), `
    SELECT u.id_utilisateur, u.login, u.nom, u.prenom, u.telephone FROM utilisateur u
    WHERE u.actif AND EXISTS (SELECT 1 FROM utilisateur_role ur JOIN role r USING (id_role) WHERE ur.id_utilisateur = u.id_utilisateur AND r.libelle = 'LIVREUR')
    ORDER BY u.nom, u.prenom`));
});
operationsRouter.post('/ventes/:id/livraison', requireRole('MAGASINIER'), async (req, res) => {
  const d = parse(z.object({ adresse: texteOpt(2000), telephone: texteOpt(30) }), req.body ?? {});
  res.status(201).json(await tx((c) => livraisons.creerLivraison(c, idParam(req.params.id), d, uid(req))));
});
// Le magasinier expédie ; seul le livreur à qui le colis est confié confirme la remise ou l'échec (contrôlé dans le service).
operationsRouter.post('/ventes/:id/livraison/statut', requireRole('MAGASINIER', 'LIVREUR'), async (req, res) => {
  const d = parse(z.object({
    statut: z.enum(['EXPÉDIÉE', 'LIVRÉE', 'ÉCHEC']),
    id_livreur: z.coerce.number().int().positive().optional().nullable(),
    code: texteOpt(10), receptionnaire: texteOpt(100), commentaire: texteOpt(500),
    montant_encaisse: montant.optional().nullable(),
    mode_encaissement: z.enum(['ESPÈCES', 'MOBILE_MONEY']).optional().nullable(),
  }), req.body);
  const l = await tx((c) => livraisons.changerStatutLivraison(c, idParam(req.params.id), d, req.user!));
  // Le code n'est connu que du client (et de l'équipe qui le lui rappelle) : jamais renvoyé au livreur.
  const r = req.user!.roles;
  if (l && !['ADMINISTRATEUR', 'MAGASINIER', 'VENDEUR'].some((x) => r.includes(x as any))) l.code_confirmation = null;
  res.json(l);
});

// ---------------------------------------------------------------- Réclamations et retours

operationsRouter.get('/reclamations', async (req, res) => res.json(await livraisons.listeReclamations(getPool(), statutQ(req.query.statut))));
operationsRouter.get('/reclamations/:id', async (req, res) => res.json(await livraisons.detailReclamation(getPool(), idParam(req.params.id))));
// Décision du responsable (séparation des tâches : le vendeur qui a vendu ne décide pas de l'avoir).
operationsRouter.post('/reclamations/:id/traiter', requireRole('RESPONSABLE'), async (req, res) => {
  const d = parse(z.object({ decision: z.enum(['ACCEPTÉE', 'REFUSÉE']), reponse: texte(1000) }), req.body);
  res.json(await tx((c) => livraisons.traiterReclamation(c, idParam(req.params.id), d.decision, d.reponse, uid(req))));
});

// ---------------------------------------------------------------- Analyse des stocks (ABC, rotation, Wilson)

operationsRouter.get('/analyse/stock', requireRole('RESPONSABLE', 'RESPONSABLE_ACHATS', 'MAGASINIER'), async (req, res) => {
  const d = parse(z.object({
    jours: z.coerce.number().int().min(30).max(730).default(HYPOTHESES_DEFAUT.jours),
    cout_commande: z.coerce.number().min(0).max(1e9).default(HYPOTHESES_DEFAUT.cout_commande),
    taux_possession: z.coerce.number().gt(0).max(1).default(HYPOTHESES_DEFAUT.taux_possession),
  }), req.query);
  res.json(await analyseStock(getPool(), { ...HYPOTHESES_DEFAUT, ...d }));
});
