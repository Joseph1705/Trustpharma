import express, { Router } from 'express';
import { z } from 'zod';
import { getPool, one, many, tx } from '../db.js';
import { requireAuth, requireRole, uid, cantonnerLivreur, masquerCouts } from '../auth.js';
import { journaliser } from '../audit.js';
import { notFound, badRequest } from '../errors.js';
import { parse, texte, texteOpt, idParam, montant } from '../validate.js';
import { creerClient, creerFournisseur, creerProduit, modifierProduit } from '../services/referentiels.js';
import { TAILLE_MAX_IMAGE, enregistrerImageProduit, supprimerImageProduit, typeImage } from '../services/images.js';

export const referentielsRouter = Router();
referentielsRouter.use(requireAuth, cantonnerLivreur, masquerCouts);

const GESTION_REF = ['RESPONSABLE_ACHATS'] as const;
const intOpt = z.coerce.number().int().min(0).optional().nullable();
const numOpt = z.coerce.number().optional().nullable();
const recherche = (q: unknown) => (typeof q === 'string' && q.trim() ? `%${q.trim()}%` : null);

// ---------------------------------------------------------------- Catégories, formes, laboratoires

referentielsRouter.get('/categories', async (_req, res) => {
  res.json(await many(getPool(), `SELECT c.*, (SELECT COUNT(*)::int FROM produit p WHERE p.id_categorie = c.id_categorie) AS nb_produits
    FROM categorie c ORDER BY code_categorie`));
});
referentielsRouter.post('/categories', requireRole(), async (req, res) => {
  const d = parse(z.object({ code_categorie: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, '3 lettres'), libelle: texte(100), description: texteOpt(2000) }), req.body);
  res.status(201).json(await one(getPool(), 'INSERT INTO categorie (code_categorie, libelle, description) VALUES ($1,$2,$3) RETURNING *', [d.code_categorie, d.libelle, d.description]));
});
referentielsRouter.put('/categories/:id', requireRole(), async (req, res) => {
  const d = parse(z.object({ libelle: texte(100), description: texteOpt(2000), actif: z.boolean() }), req.body);
  const r = await one(getPool(), 'UPDATE categorie SET libelle=$2, description=$3, actif=$4 WHERE id_categorie=$1 RETURNING *', [idParam(req.params.id), d.libelle, d.description, d.actif]);
  if (!r) throw notFound();
  res.json(r);
});

referentielsRouter.get('/formes', async (_req, res) => res.json(await many(getPool(), 'SELECT * FROM forme_pharmaceutique ORDER BY code_forme')));
referentielsRouter.post('/formes', requireRole(), async (req, res) => {
  const d = parse(z.object({ code_forme: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, '2 lettres'), libelle: texte(50) }), req.body);
  res.status(201).json(await one(getPool(), 'INSERT INTO forme_pharmaceutique (code_forme, libelle) VALUES ($1,$2) RETURNING *', [d.code_forme, d.libelle]));
});

referentielsRouter.get('/laboratoires', async (_req, res) => res.json(await many(getPool(), 'SELECT * FROM laboratoire ORDER BY nom')));
referentielsRouter.post('/laboratoires', requireRole(...GESTION_REF), async (req, res) => {
  const d = parse(z.object({ nom: texte(150), pays: texteOpt(100) }), req.body);
  res.status(201).json(await one(getPool(), 'INSERT INTO laboratoire (nom, pays) VALUES ($1,$2) RETURNING *', [d.nom, d.pays]));
});
referentielsRouter.put('/laboratoires/:id', requireRole(...GESTION_REF), async (req, res) => {
  const d = parse(z.object({ nom: texte(150), pays: texteOpt(100), actif: z.boolean() }), req.body);
  const r = await one(getPool(), 'UPDATE laboratoire SET nom=$2, pays=$3, actif=$4 WHERE id_laboratoire=$1 RETURNING *', [idParam(req.params.id), d.nom, d.pays, d.actif]);
  if (!r) throw notFound();
  res.json(r);
});

// ---------------------------------------------------------------- Produits

const produitBase = {
  designation: texte(150),
  dci: texteOpt(150),
  dosage_mg: intOpt,
  id_categorie: z.coerce.number().int().positive(),
  id_forme: z.coerce.number().int().positive(),
  id_laboratoire: z.coerce.number().int().positive().optional().nullable(),
  code_gtin: z.string().trim().regex(/^[0-9]{8,14}$/, '8 à 14 chiffres').optional().nullable().or(z.literal('').transform(() => null)),
  numero_amm: texteOpt(100),
  classe_reglementaire: texteOpt(30),
  sur_ordonnance: z.boolean().optional(),
  temperature_min: numOpt,
  temperature_max: numOpt,
  seuil_min: z.coerce.number().int().min(0).optional(),
  seuil_reappro: intOpt,
  stock_securite: intOpt,
  prix_vente: montant.optional(),
};

referentielsRouter.get('/produits', async (req, res) => {
  const q = recherche(req.query.q);
  res.json(await many(getPool(), `
    SELECT p.*, s.stock_physique, s.stock_utilisable, s.valeur_stock, s.prochaine_peremption, s.nb_lots,
           s.code_categorie, s.categorie, s.code_forme, f.libelle AS forme, l.nom AS laboratoire
    FROM produit p JOIN v_stock_produit s USING (id_produit)
    JOIN forme_pharmaceutique f ON f.id_forme = p.id_forme
    LEFT JOIN laboratoire l ON l.id_laboratoire = p.id_laboratoire
    WHERE ($1::text IS NULL OR p.code_produit ILIKE $1 OR p.designation ILIKE $1 OR p.dci ILIKE $1 OR p.code_gtin ILIKE $1)
      AND ($2::bigint IS NULL OR p.id_categorie = $2)
      AND ($3::boolean IS NULL OR p.actif = $3)
    ORDER BY p.code_produit LIMIT 500`,
  [q, req.query.categorie ? Number(req.query.categorie) : null, req.query.actif === undefined ? null : req.query.actif === 'true']));
});

referentielsRouter.get('/produits/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const p = await one(getPool(), `
    SELECT p.*, s.stock_physique, s.stock_utilisable, s.valeur_stock, s.prochaine_peremption, s.categorie, s.code_categorie,
           s.code_forme, f.libelle AS forme, l.nom AS laboratoire
    FROM produit p JOIN v_stock_produit s USING (id_produit) JOIN forme_pharmaceutique f ON f.id_forme = p.id_forme
    LEFT JOIN laboratoire l ON l.id_laboratoire = p.id_laboratoire WHERE p.id_produit = $1`, [id]);
  if (!p) throw notFound('Produit introuvable');
  p.lots = await many(getPool(), 'SELECT * FROM v_lot WHERE id_produit = $1 ORDER BY (quantite_disponible > 0) DESC, date_peremption', [id]);
  p.fournisseurs = await many(getPool(), `SELECT pf.*, f.code_fournisseur, f.raison_sociale FROM produit_fournisseur pf
    JOIN fournisseur f USING (id_fournisseur) WHERE pf.id_produit = $1 ORDER BY pf.prix_achat_reference NULLS LAST`, [id]);
  res.json(p);
});

referentielsRouter.post('/produits', requireRole(...GESTION_REF), async (req, res) => {
  const d = parse(z.object({ ...produitBase, segment_mole: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4}$/, '4 lettres').optional().nullable().or(z.literal('').transform(() => null)) }), req.body);
  res.status(201).json(await tx((c) => creerProduit(c, d)));
});

referentielsRouter.put('/produits/:id', requireRole(...GESTION_REF), async (req, res) => {
  const d = parse(z.object({ ...produitBase, actif: z.boolean().optional() }).partial().strict(), req.body);
  res.json(await tx((c) => modifierProduit(c, idParam(req.params.id), d)));
});

// Image du produit : envoyée telle quelle (corps binaire), type vérifié sur les octets.
// La lecture est publique (boutique) : voir routes/boutique.ts.
const corpsImage = express.raw({ type: () => true, limit: TAILLE_MAX_IMAGE });
referentielsRouter.put('/produits/:id/image', requireRole(...GESTION_REF), corpsImage, async (req, res) => {
  res.json(await tx((c) => enregistrerImageProduit(c, idParam(req.params.id), req.body)));
});
referentielsRouter.delete('/produits/:id/image', requireRole(...GESTION_REF), async (req, res) => {
  res.json(await tx((c) => supprimerImageProduit(c, idParam(req.params.id))));
});

// ---------------------------------------------------------------- Fournisseurs

const fournisseurSchema = z.object({
  raison_sociale: texte(150),
  contact: texteOpt(100),
  email: z.string().trim().email().max(150).optional().nullable().or(z.literal('').transform(() => null)),
  telephone: texteOpt(30),
  adresse: texteOpt(2000),
  delai_livraison_jours: intOpt,
});

referentielsRouter.get('/fournisseurs', async (req, res) => {
  const q = recherche(req.query.q);
  res.json(await many(getPool(), `
    SELECT f.*, (SELECT COUNT(*)::int FROM produit_fournisseur pf WHERE pf.id_fournisseur = f.id_fournisseur) AS nb_produits,
           (SELECT COUNT(*)::int FROM bon_commande bc WHERE bc.id_fournisseur = f.id_fournisseur AND bc.statut IN ('VALIDÉ','PARTIELLEMENT_REÇU')) AS commandes_en_cours
    FROM fournisseur f WHERE ($1::text IS NULL OR f.code_fournisseur ILIKE $1 OR f.raison_sociale ILIKE $1)
    ORDER BY f.raison_sociale`, [q]));
});

referentielsRouter.get('/fournisseurs/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const f = await one(getPool(), 'SELECT * FROM fournisseur WHERE id_fournisseur = $1', [id]);
  if (!f) throw notFound('Fournisseur introuvable');
  f.produits = await many(getPool(), `SELECT pf.*, p.code_produit, p.designation FROM produit_fournisseur pf JOIN produit p USING (id_produit)
    WHERE pf.id_fournisseur = $1 ORDER BY p.code_produit`, [id]);
  f.commandes = await many(getPool(), 'SELECT id_bc, reference_bc, date_bc, statut, montant_total FROM bon_commande WHERE id_fournisseur = $1 ORDER BY date_bc DESC LIMIT 20', [id]);
  res.json(f);
});

referentielsRouter.post('/fournisseurs', requireRole(...GESTION_REF), async (req, res) => {
  const d = parse(fournisseurSchema.extend({ segment_nom: z.string().trim().toUpperCase().regex(/^[A-Z]{4}$/, '4 lettres').optional().nullable().or(z.literal('').transform(() => null)) }), req.body);
  res.status(201).json(await tx((c) => creerFournisseur(c, d)));
});

referentielsRouter.put('/fournisseurs/:id', requireRole(...GESTION_REF), async (req, res) => {
  const d = parse(fournisseurSchema.extend({ actif: z.boolean() }), req.body);
  const r = await one(getPool(), `UPDATE fournisseur SET raison_sociale=$2, contact=$3, email=$4, telephone=$5, adresse=$6,
    delai_livraison_jours=$7, actif=$8 WHERE id_fournisseur=$1 RETURNING *`,
  [idParam(req.params.id), d.raison_sociale, d.contact, d.email ?? null, d.telephone, d.adresse, d.delai_livraison_jours ?? null, d.actif]);
  if (!r) throw notFound('Fournisseur introuvable');
  res.json(r);
});

referentielsRouter.put('/fournisseurs/:id/produits/:idProduit', requireRole(...GESTION_REF), async (req, res) => {
  const d = parse(z.object({ prix_achat_reference: montant.optional().nullable(), reference_fournisseur: texteOpt(100), delai_livraison_jours: intOpt }), req.body);
  res.json(await one(getPool(), `INSERT INTO produit_fournisseur (id_produit, id_fournisseur, prix_achat_reference, reference_fournisseur, delai_livraison_jours)
    VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id_produit, id_fournisseur) DO UPDATE SET prix_achat_reference = EXCLUDED.prix_achat_reference,
    reference_fournisseur = EXCLUDED.reference_fournisseur, delai_livraison_jours = EXCLUDED.delai_livraison_jours RETURNING *`,
  [idParam(req.params.idProduit), idParam(req.params.id), d.prix_achat_reference ?? null, d.reference_fournisseur, d.delai_livraison_jours ?? null]));
});

referentielsRouter.delete('/fournisseurs/:id/produits/:idProduit', requireRole(...GESTION_REF), async (req, res) => {
  await getPool().query('DELETE FROM produit_fournisseur WHERE id_fournisseur = $1 AND id_produit = $2', [idParam(req.params.id), idParam(req.params.idProduit)]);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- Clients

const clientSchema = z.object({
  type_client: z.enum(['B2B', 'B2C']),
  nom: texteOpt(100),
  prenom: texteOpt(100),
  raison_sociale: texteOpt(150),
  email: z.string().trim().email().max(150).optional().nullable().or(z.literal('').transform(() => null)),
  telephone: texteOpt(30),
  adresse: texteOpt(2000),
  numero_agrement: texteOpt(100),
});

referentielsRouter.get('/clients', async (req, res) => {
  const q = recherche(req.query.q);
  res.json(await many(getPool(), `
    SELECT cl.*, COALESCE(cl.raison_sociale, concat_ws(' ', cl.prenom, cl.nom)) AS libelle,
           (SELECT COUNT(*)::int FROM commande c WHERE c.id_client = cl.id_client AND c.statut <> 'ANNULÉE') AS nb_ventes,
           (SELECT COALESCE(SUM(c.montant_total),0) FROM commande c WHERE c.id_client = cl.id_client AND c.statut IN ('VALIDÉE','PAYÉE','PARTIELLEMENT_PAYÉE')) AS total_achats
    FROM client cl WHERE ($1::text IS NULL OR cl.code_client ILIKE $1 OR cl.nom ILIKE $1 OR cl.prenom ILIKE $1 OR cl.raison_sociale ILIKE $1 OR cl.telephone ILIKE $1)
      AND ($2::text IS NULL OR cl.type_client = $2)
    ORDER BY cl.code_client`, [q, req.query.type === 'B2B' || req.query.type === 'B2C' ? req.query.type : null]));
});

referentielsRouter.get('/clients/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const c = await one(getPool(), `SELECT cl.*, COALESCE(cl.raison_sociale, concat_ws(' ', cl.prenom, cl.nom)) AS libelle,
      j.type_mime AS justificatif_type, j.date_depot AS justificatif_date, concat_ws(' ', v.prenom, v.nom) AS verificateur_agrement
    FROM client cl LEFT JOIN client_justificatif j USING (id_client) LEFT JOIN utilisateur v ON v.id_utilisateur = cl.id_verificateur_agrement
    WHERE cl.id_client = $1`, [id]);
  if (!c) throw notFound('Client introuvable');
  c.ventes = await many(getPool(), `SELECT c.id_commande, c.reference_commande, c.date_commande, c.statut, c.montant_total
    FROM commande c WHERE c.id_client = $1 ORDER BY c.date_commande DESC LIMIT 50`, [id]);
  res.json(c);
});

referentielsRouter.post('/clients', requireRole('VENDEUR'), async (req, res) => {
  const d = parse(clientSchema, req.body);
  res.status(201).json(await tx((c) => creerClient(c, d)));
});

referentielsRouter.put('/clients/:id', requireRole('VENDEUR'), async (req, res) => {
  const d = parse(clientSchema.omit({ type_client: true }).extend({ compte_actif: z.boolean() }), req.body);
  // Le vendeur saisit le numéro d'agrément mais ne le reconnaît pas : un numéro nouveau ou changé
  // repart « à vérifier » jusqu'à la décision d'un responsable (POST /clients/:id/agrement).
  const id = idParam(req.params.id);
  const r = await tx(async (c) => {
    const avant = await one(c, 'SELECT numero_agrement, agrement_verifie FROM client WHERE id_client = $1 FOR UPDATE', [id]);
    if (!avant) throw notFound('Client introuvable');
    const change = (d.numero_agrement ?? null) !== (avant.numero_agrement ?? null);
    const apres = await one(c, `UPDATE client SET nom=$2, prenom=$3, raison_sociale=$4, email=$5, telephone=$6, adresse=$7,
      numero_agrement=$8, compte_actif=$9,
      agrement_verifie = CASE WHEN $10 THEN FALSE ELSE agrement_verifie END,
      date_verification_agrement = CASE WHEN $10 THEN NULL ELSE date_verification_agrement END,
      id_verificateur_agrement = CASE WHEN $10 THEN NULL ELSE id_verificateur_agrement END
      WHERE id_client=$1 RETURNING *`,
    [id, d.nom, d.prenom, d.raison_sociale, d.email ?? null, d.telephone, d.adresse, d.numero_agrement, d.compte_actif, change]);
    if (change && avant.numero_agrement && avant.agrement_verifie)
      await journaliser(c, uid(req), 'AGREMENT_RETIRE', 'client', id, { numero_agrement: avant.numero_agrement, motif: 'Numéro modifié' });
    return apres;
  });
  res.json(r);
});

// ---------------------------------------------------------------- Agrément professionnel : justificatif et vérification

const TYPES_JUSTIFICATIF = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
const typeJustificatif = (b: Buffer) => typeImage(b) ?? (b.length >= 5 && b.toString('ascii', 0, 5) === '%PDF-' ? 'application/pdf' : null);

referentielsRouter.put('/clients/:id/justificatif', requireRole('VENDEUR', 'RESPONSABLE'), corpsImage, async (req, res) => {
  const id = idParam(req.params.id);
  const b = req.body;
  if (!Buffer.isBuffer(b) || b.length === 0) throw badRequest('Envoyez le scan de l’agrément (PDF, JPEG, PNG ou WebP)');
  const type = typeJustificatif(b);
  if (!type || !TYPES_JUSTIFICATIF.includes(type)) throw badRequest('Format non reconnu : PDF, JPEG, PNG ou WebP uniquement');
  const r = await tx(async (c) => {
    const cl = await one(c, 'SELECT id_client, numero_agrement FROM client WHERE id_client = $1 FOR UPDATE', [id]);
    if (!cl) throw notFound('Client introuvable');
    if (!cl.numero_agrement) throw badRequest('Saisissez d’abord le numéro d’agrément du client');
    await c.query(`INSERT INTO client_justificatif (id_client, type_mime, contenu, taille, id_depose_par) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (id_client) DO UPDATE SET type_mime = EXCLUDED.type_mime, contenu = EXCLUDED.contenu, taille = EXCLUDED.taille,
        date_depot = NOW(), id_depose_par = EXCLUDED.id_depose_par`, [id, type, b, b.length, uid(req)]);
    await journaliser(c, uid(req), 'JUSTIFICATIF_AGREMENT_DEPOSE', 'client', id, { type, taille: b.length });
    return { ok: true, type_mime: type, taille: b.length };
  });
  res.json(r);
});

referentielsRouter.get('/clients/:id/justificatif', requireRole('VENDEUR', 'RESPONSABLE'), async (req, res) => {
  const j = await one(getPool(), 'SELECT type_mime, contenu FROM client_justificatif WHERE id_client = $1', [idParam(req.params.id)]);
  if (!j) throw notFound('Aucun justificatif déposé pour ce client');
  res.setHeader('Content-Type', j.type_mime);
  res.setHeader('Cache-Control', 'private, no-store');
  // Les images n'ont besoin de rien ; le lecteur PDF du navigateur doit pouvoir s'afficher.
  if (j.type_mime !== 'application/pdf') res.setHeader('Content-Security-Policy', "default-src 'none'");
  res.setHeader('Content-Disposition', `inline; filename="justificatif-agrement-${idParam(req.params.id)}${j.type_mime === 'application/pdf' ? '.pdf' : ''}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(j.contenu);
});

// Seul un responsable reconnaît l'agrément qui ouvre l'accès aux stupéfiants, et seulement sur justificatif.
referentielsRouter.post('/clients/:id/agrement', requireRole('RESPONSABLE'), async (req, res) => {
  const d = parse(z.object({ verifie: z.boolean(), motif: texteOpt(500) }), req.body);
  const id = idParam(req.params.id);
  const r = await tx(async (c) => {
    const cl = await one(c, `SELECT cl.id_client, cl.numero_agrement, cl.agrement_verifie,
        EXISTS (SELECT 1 FROM client_justificatif j WHERE j.id_client = cl.id_client) AS a_justificatif
      FROM client cl WHERE cl.id_client = $1 FOR UPDATE`, [id]);
    if (!cl) throw notFound('Client introuvable');
    if (!cl.numero_agrement) throw badRequest('Ce client n’a pas de numéro d’agrément');
    if (d.verifie) {
      if (!cl.a_justificatif) throw badRequest('Joignez le scan de l’agrément avant de le vérifier');
      await c.query(`UPDATE client SET agrement_verifie = TRUE, date_verification_agrement = NOW(), id_verificateur_agrement = $2
        WHERE id_client = $1`, [id, uid(req)]);
      await journaliser(c, uid(req), 'AGREMENT_VERIFIE', 'client', id, { numero_agrement: cl.numero_agrement });
    } else {
      if (!d.motif) throw badRequest('Indiquez pourquoi l’agrément est refusé ou retiré');
      await c.query(`UPDATE client SET agrement_verifie = FALSE, date_verification_agrement = NULL, id_verificateur_agrement = NULL
        WHERE id_client = $1`, [id]);
      await journaliser(c, uid(req), 'AGREMENT_RETIRE', 'client', id, { numero_agrement: cl.numero_agrement, motif: d.motif });
    }
    return one(c, 'SELECT * FROM client WHERE id_client = $1', [id]);
  });
  res.json(r);
});

// ---------------------------------------------------------------- Entrepôts et emplacements

referentielsRouter.get('/emplacements', async (_req, res) => {
  res.json(await many(getPool(), `SELECT e.*, en.code_entrepot, en.nom AS entrepot,
      (SELECT COUNT(*)::int FROM lot l WHERE l.id_emplacement = e.id_emplacement AND l.quantite_disponible > 0) AS nb_lots
    FROM emplacement e JOIN entrepot en USING (id_entrepot) ORDER BY en.code_entrepot, e.code_emplacement`));
});
referentielsRouter.get('/entrepots', async (_req, res) => res.json(await many(getPool(), `SELECT en.*,
    (SELECT COUNT(*)::int FROM emplacement e WHERE e.id_entrepot = en.id_entrepot AND e.actif) AS nb_emplacements
  FROM entrepot en ORDER BY en.code_entrepot`)));
referentielsRouter.post('/entrepots', requireRole(), async (req, res) => {
  const d = parse(z.object({ code_entrepot: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,50}$/, 'majuscules, chiffres et tirets'), nom: texte(100), adresse: texteOpt(2000) }), req.body);
  res.status(201).json(await one(getPool(), 'INSERT INTO entrepot (code_entrepot, nom, adresse) VALUES ($1,$2,$3) RETURNING *', [d.code_entrepot, d.nom, d.adresse]));
});
referentielsRouter.put('/entrepots/:id', requireRole(), async (req, res) => {
  const d = parse(z.object({ nom: texte(100), adresse: texteOpt(2000), actif: z.boolean() }), req.body);
  const id = idParam(req.params.id);
  if (!d.actif) {
    const occupe = await one(getPool(), `SELECT 1 FROM lot l JOIN emplacement e USING (id_emplacement)
      WHERE e.id_entrepot = $1 AND l.quantite_disponible > 0 LIMIT 1`, [id]);
    if (occupe) throw badRequest('Cet entrepôt contient encore du stock : transférez les lots avant de le désactiver');
  }
  const r = await one(getPool(), 'UPDATE entrepot SET nom=$2, adresse=$3, actif=$4 WHERE id_entrepot=$1 RETURNING *', [id, d.nom, d.adresse, d.actif]);
  if (!r) throw notFound('Entrepôt introuvable');
  res.json(r);
});
referentielsRouter.post('/emplacements', requireRole('MAGASINIER'), async (req, res) => {
  const d = parse(z.object({ id_entrepot: z.coerce.number().int().positive(), code_emplacement: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,50}$/, 'majuscules, chiffres et tirets'), zone: texteOpt(50), temperature_controlee: z.boolean().default(false) }), req.body);
  const ent = await one(getPool(), 'SELECT actif FROM entrepot WHERE id_entrepot = $1', [d.id_entrepot]);
  if (!ent) throw notFound('Entrepôt introuvable');
  if (!ent.actif) throw badRequest('Cet entrepôt est désactivé');
  res.status(201).json(await one(getPool(), 'INSERT INTO emplacement (id_entrepot, code_emplacement, zone, temperature_controlee) VALUES ($1,$2,$3,$4) RETURNING *', [d.id_entrepot, d.code_emplacement, d.zone, d.temperature_controlee]));
});
referentielsRouter.put('/emplacements/:id', requireRole('MAGASINIER'), async (req, res) => {
  const d = parse(z.object({ zone: texteOpt(50), temperature_controlee: z.boolean(), actif: z.boolean() }), req.body);
  if (!d.actif) {
    const occupe = await one(getPool(), 'SELECT 1 FROM lot WHERE id_emplacement = $1 AND quantite_disponible > 0 LIMIT 1', [idParam(req.params.id)]);
    if (occupe) throw badRequest('Cet emplacement contient encore du stock : transférez les lots avant de le désactiver');
  }
  const r = await one(getPool(), 'UPDATE emplacement SET zone=$2, temperature_controlee=$3, actif=$4 WHERE id_emplacement=$1 RETURNING *', [idParam(req.params.id), d.zone, d.temperature_controlee, d.actif]);
  if (!r) throw notFound();
  res.json(r);
});
