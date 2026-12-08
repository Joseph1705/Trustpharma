import { Router } from 'express';
import { z } from 'zod';
import { getPool, one, many, tx } from '../db.js';
import { notFound } from '../errors.js';
import { parse, texte, texteOpt, idParam } from '../validate.js';
import { factureVentePdf } from '../pdf.js';
import { servirImageProduit } from '../services/images.js';
import { detailVente } from '../services/ventes.js';
import * as b from '../services/boutique.js';
import * as liv from '../services/livraisons.js';

/**
 * Routes publiques, montées avant les routes du personnel (qui exigent une session) :
 * l'image d'un produit est lue aussi bien par la gestion que par la boutique.
 */
export const publicRouter = Router();
publicRouter.get('/produits/:id/image', async (req, res) => {
  await servirImageProduit(getPool(), idParam(req.params.id), req, res);
});

/** API de la boutique en ligne : /api/boutique/* */
export const boutiqueRouter = Router();

const email = z.string().trim().toLowerCase().email('adresse e-mail invalide').max(150);
const motDePasse = z.string().min(8, '8 caractères minimum').max(200);
const telephone = z.string().trim().min(6, 'numéro trop court').max(30);

boutiqueRouter.get('/parametres', async (_req, res) => {
  const p = await many(getPool(), `SELECT cle, valeur FROM parametre WHERE cle IN ('devise','taux_tva')`);
  const v = Object.fromEntries(p.map((x) => [x.cle, x.valeur]));
  res.json({ devise: v.devise ?? 'CDF', taux_tva: Number(v.taux_tva ?? 0) });
});

// ---------------------------------------------------------------- Catalogue

boutiqueRouter.get('/categories', async (_req, res) => res.json(await b.categoriesCatalogue(getPool())));
boutiqueRouter.get('/produits', async (req, res) => {
  const d = parse(z.object({
    q: z.string().max(100).optional(),
    categorie: z.coerce.number().int().positive().optional(),
    disponibles: z.enum(['true', 'false']).optional(),
  }), req.query);
  res.json(await b.catalogue(getPool(), { q: d.q, categorie: d.categorie, disponibles: d.disponibles === 'true' }));
});
boutiqueRouter.get('/produits/:id', async (req, res) => res.json(await b.produitCatalogue(getPool(), idParam(req.params.id))));

// ---------------------------------------------------------------- Compte client

boutiqueRouter.post('/compte/inscription', async (req, res) => {
  b.limiter(`inscription|${req.ip}`, 10, 60 * 60_000);
  const d = parse(z.object({
    type_client: z.enum(['B2C', 'B2B']),
    nom: texteOpt(100), prenom: texteOpt(100), raison_sociale: texteOpt(150), numero_agrement: texteOpt(100),
    email, mot_de_passe: motDePasse, telephone, adresse: texteOpt(2000),
  }), req.body);
  const compte = await tx((c) => b.inscrireClient(c, d));
  b.ouvrirSessionClient(res, compte.id_client);
  res.status(201).json(compte);
});

boutiqueRouter.post('/compte/connexion', async (req, res) => {
  const d = parse(z.object({ email, mot_de_passe: z.string().min(1).max(200) }), req.body);
  const cle = `connexion|${d.email}|${req.ip}`;
  b.limiter(cle, 8, 10 * 60_000);
  const compte = await b.connecterClient(getPool(), d.email, d.mot_de_passe);
  b.oublierEssais(cle);
  b.ouvrirSessionClient(res, compte.id_client);
  res.json(compte);
});

boutiqueRouter.post('/compte/deconnexion', (_req, res) => {
  b.fermerSessionClient(res);
  res.json({ ok: true });
});

boutiqueRouter.get('/compte', b.requireClient, async (req, res) => res.json(await b.compteClient(getPool(), req.client!.id)));
boutiqueRouter.put('/compte', b.requireClient, async (req, res) => {
  const d = parse(z.object({ nom: texteOpt(100), prenom: texteOpt(100), raison_sociale: texteOpt(150), telephone: texteOpt(30), adresse: texteOpt(2000) }), req.body);
  res.json(await b.modifierCompte(getPool(), req.client!.id, d));
});
boutiqueRouter.put('/compte/mot-de-passe', b.requireClient, async (req, res) => {
  const d = parse(z.object({ actuel: z.string().min(1).max(200), nouveau: motDePasse }), req.body);
  b.limiter(`mdp|${req.client!.id}`, 8, 10 * 60_000);
  res.json(await b.changerMotDePasse(getPool(), req.client!.id, d.actuel, d.nouveau));
});

// ---------------------------------------------------------------- Commandes du client connecté

boutiqueRouter.get('/commandes', b.requireClient, async (req, res) => res.json(await b.mesCommandes(getPool(), req.client!.id)));
boutiqueRouter.get('/commandes/:id', b.requireClient, async (req, res) => res.json(await b.maCommande(getPool(), req.client!.id, idParam(req.params.id))));

boutiqueRouter.post('/commandes', b.requireClient, async (req, res) => {
  const d = parse(z.object({
    lignes: z.array(z.object({
      id_produit: z.coerce.number().int().positive(),
      quantite: z.coerce.number().int().min(1, 'quantité minimale : 1').max(10_000),
    })).min(1, 'Votre panier est vide').max(60, '60 produits au maximum par commande'),
    adresse_livraison: texte(2000),
    telephone_livraison: telephone,
    mode_paiement_prevu: z.enum(['À_LA_LIVRAISON', 'MOBILE_MONEY', 'VIREMENT']),
    reference_paiement_client: texteOpt(100),
    reference_ordonnance: texteOpt(100),
    prescripteur: texteOpt(150),
    note_client: texteOpt(1000),
  }), req.body);
  res.status(201).json(await tx((c) => b.passerCommande(c, req.client!.id, d)));
});

boutiqueRouter.post('/commandes/:id/annuler', b.requireClient, async (req, res) => {
  res.json(await tx((c) => b.annulerMaCommande(c, req.client!.id, idParam(req.params.id))));
});

boutiqueRouter.post('/commandes/:id/paiement', b.requireClient, async (req, res) => {
  const d = parse(z.object({ mode: z.enum(['MOBILE_MONEY', 'VIREMENT']), reference: texte(100) }), req.body);
  res.json(await tx((c) => b.declarerPaiement(c, req.client!.id, idParam(req.params.id), d.mode, d.reference)));
});

boutiqueRouter.get('/commandes/:id/facture.pdf', b.requireClient, async (req, res) => {
  const id = idParam(req.params.id);
  const own = await one(getPool(), 'SELECT 1 FROM commande WHERE id_commande = $1 AND id_client = $2', [id, req.client!.id]);
  if (!own) throw notFound('Commande introuvable');
  const v = await detailVente(getPool(), id);
  if (!v.facture) throw notFound('La facture est émise quand la commande est confirmée');
  const devise = (await one(getPool(), `SELECT valeur FROM parametre WHERE cle = 'devise'`))?.valeur ?? 'CDF';
  await factureVentePdf(res, v, devise);
});

// ---------------------------------------------------------------- Réclamations du client connecté

boutiqueRouter.get('/reclamations', b.requireClient, async (req, res) => res.json(await liv.reclamationsDuClient(getPool(), req.client!.id)));
boutiqueRouter.post('/commandes/:id/reclamations', b.requireClient, async (req, res) => {
  b.limiter(`reclamation|${req.client!.id}`, 10, 60 * 60_000);
  const d = parse(z.object({
    motif: z.enum(['ERREUR_PRÉPARATION', 'PRODUIT_ENDOMMAGÉ', 'RAPPEL_LOT']),
    description: texte(2000),
    lignes: z.array(z.object({ id_ligne: z.coerce.number().int().positive(), quantite: z.coerce.number().int().min(1) }))
      .min(1, 'Choisissez au moins un produit').max(60),
  }), req.body);
  const idCommande = idParam(req.params.id);
  const r = await tx(async (c) => liv.ouvrirReclamation(c, req.client!.id, { ...d, id_commande: idCommande }, await b.idCompteBoutique(c)));
  res.status(201).json(r);
});

boutiqueRouter.use((_req, res) => res.status(404).json({ erreur: 'Route inconnue' }));
