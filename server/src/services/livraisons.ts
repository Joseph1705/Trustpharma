import { randomInt } from 'node:crypto';
import type { Db } from '../db.js';
import { one, many } from '../db.js';
import { refs } from '../codes.js';
import { conflict, forbidden, notFound, unprocessable } from '../errors.js';
import type { Utilisateur } from '../auth.js';
import { fromCents, toCents } from '../money.js';
import { journaliser } from '../audit.js';

// ---------------------------------------------------------------- Livraisons

export type StatutLivraison = 'EN_PRÉPARATION' | 'EXPÉDIÉE' | 'LIVRÉE' | 'ÉCHEC';

/** Transitions permises : une livraison en échec peut repartir (nouvelle tentative). */
const SUIVANTS: Record<StatutLivraison, StatutLivraison[]> = {
  EN_PRÉPARATION: ['EXPÉDIÉE'],
  EXPÉDIÉE: ['LIVRÉE', 'ÉCHEC'],
  ÉCHEC: ['EXPÉDIÉE'],
  LIVRÉE: [],
};

export async function livraisonDeCommande(db: Db, idCommande: number) {
  const l = await one(db, 'SELECT * FROM livraison WHERE id_commande = $1', [idCommande]);
  if (!l) return null;
  l.evenements = await many(db, `
    SELECT e.statut, e.commentaire, e.date_evenement, concat_ws(' ', u.prenom, u.nom) AS par
    FROM livraison_evenement e JOIN utilisateur u USING (id_utilisateur)
    WHERE e.id_livraison = $1 ORDER BY e.date_evenement, e.id_evenement`, [l.id_livraison]);
  return l;
}

/** Crée la livraison d'une vente validée. L'adresse vient de la commande en ligne, sinon de la fiche client. */
export async function creerLivraison(db: Db, idCommande: number, d: { adresse?: string | null; telephone?: string | null }, idUtilisateur: number) {
  const c = await one(db, `
    SELECT c.id_commande, c.statut, c.adresse_livraison, c.telephone_livraison, cl.adresse, cl.telephone
    FROM commande c LEFT JOIN client cl USING (id_client) WHERE c.id_commande = $1 FOR UPDATE OF c`, [idCommande]);
  if (!c) throw notFound('Vente introuvable');
  if (!['VALIDÉE', 'PARTIELLEMENT_PAYÉE', 'PAYÉE'].includes(c.statut)) throw conflict('Seule une vente validée peut être livrée');
  if (await one(db, 'SELECT 1 FROM livraison WHERE id_commande = $1', [idCommande])) throw conflict('Cette vente a déjà une livraison');
  const adresse = d.adresse || c.adresse_livraison || c.adresse;
  if (!adresse) throw unprocessable('Indiquez l’adresse de livraison');
  const reference = await refs.livraison(db);
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const l = await one(db, `
    INSERT INTO livraison (reference, id_commande, adresse, telephone, code_confirmation)
    VALUES ($1, $2, $3, $4, $5) RETURNING id_livraison`,
    [reference, idCommande, adresse, d.telephone || c.telephone_livraison || c.telephone || null, code]);
  await db.query('INSERT INTO livraison_evenement (id_livraison, statut, commentaire, id_utilisateur) VALUES ($1, $2, $3, $4)',
    [l!.id_livraison, 'EN_PRÉPARATION', 'Commande en préparation à l’entrepôt', idUtilisateur]);
  await journaliser(db, idUtilisateur, 'LIVRAISON_CREEE', 'commande', idCommande, { reference });
  return livraisonDeCommande(db, idCommande);
}

export interface ChangementLivraison {
  statut: StatutLivraison;
  id_livreur?: number | null;
  code?: string | null;
  receptionnaire?: string | null;
  commentaire?: string | null;
  montant_encaisse?: number | null;
  mode_encaissement?: 'ESPÈCES' | 'MOBILE_MONEY' | null;
}

const aRole = (u: Utilisateur, r: string) => u.roles.includes('ADMINISTRATEUR') || u.roles.includes(r as any);

/**
 * Séparation des tâches : le magasinier prépare et confie le colis à un compte livreur ;
 * seul ce livreur confirme la remise (avec le code du client) ou déclare l'échec.
 */
export async function changerStatutLivraison(db: Db, idCommande: number, d: ChangementLivraison, u: Utilisateur) {
  const idUtilisateur = u.id;
  const l = await one(db, 'SELECT * FROM livraison WHERE id_commande = $1 FOR UPDATE', [idCommande]);
  if (!l) throw notFound('Aucune livraison pour cette vente');
  if (d.statut === 'EXPÉDIÉE' && !aRole(u, 'MAGASINIER')) throw forbidden('Seul le magasinier expédie un colis');
  if (d.statut !== 'EXPÉDIÉE' && !u.roles.includes('ADMINISTRATEUR')) {
    // Livraisons expédiées avant les comptes livreurs : le magasinier peut encore les clôturer.
    const autorise = l.id_livreur == null ? aRole(u, 'MAGASINIER') : Number(l.id_livreur) === idUtilisateur;
    if (!autorise) throw forbidden('Seul le livreur à qui le colis est confié peut confirmer la remise ou l’échec');
  }
  if (!SUIVANTS[l.statut as StatutLivraison].includes(d.statut)) {
    throw conflict(`Une livraison « ${l.statut.toLowerCase()} » ne peut pas passer à « ${d.statut.toLowerCase()} »`);
  }
  let commentaire = d.commentaire ?? null;
  if (d.statut === 'EXPÉDIÉE') {
    const idLivreur = d.id_livreur ?? l.id_livreur;
    if (!idLivreur) throw unprocessable('Choisissez le livreur');
    const lv = await one(db, `
      SELECT u.id_utilisateur, concat_ws(' ', u.prenom, u.nom) AS nom FROM utilisateur u
      WHERE u.id_utilisateur = $1 AND u.actif AND EXISTS (SELECT 1 FROM utilisateur_role ur JOIN role r USING (id_role)
        WHERE ur.id_utilisateur = u.id_utilisateur AND r.libelle = 'LIVREUR')`, [idLivreur]);
    if (!lv) throw unprocessable('Ce compte n’est pas un livreur actif');
    const livreur = lv.nom;
    await db.query('UPDATE livraison SET statut = $2, livreur = $3, id_livreur = $4, date_expedition = NOW() WHERE id_livraison = $1',
      [l.id_livraison, d.statut, livreur, lv.id_utilisateur]);
    commentaire = commentaire ?? `Remise au livreur ${livreur}`;
  } else if (d.statut === 'LIVRÉE') {
    // Preuve de livraison : le code que seul le client connaît.
    if (!d.code || d.code.trim() !== l.code_confirmation) throw unprocessable('Code de confirmation incorrect : demandez au client le code affiché dans son compte');
    if (!d.receptionnaire) throw unprocessable('Indiquez qui a reçu le colis');
    // Paiement à la livraison : le livreur déclare ce qu'il a encaissé ; le comptable le confirmera à la remise de l'argent.
    const fin = await one(db, `
      SELECT c.mode_paiement_prevu,
             COALESCE(f.montant_ttc - (SELECT COALESCE(SUM(p.montant), 0) FROM paiement p WHERE p.id_facture = f.id_facture AND p.statut = 'VALIDÉ'), 0) AS reste
      FROM commande c LEFT JOIN facture f ON f.id_commande = c.id_commande AND f.statut <> 'ANNULÉE' WHERE c.id_commande = $1`, [idCommande]);
    const reste = toCents(Number(fin.reste));
    const encaisse = d.montant_encaisse && d.montant_encaisse > 0 ? d.montant_encaisse : null;
    if (encaisse == null && fin.mode_paiement_prevu === 'À_LA_LIVRAISON' && reste > 0)
      throw unprocessable(`Paiement à la livraison : indiquez le montant encaissé (${fromCents(reste)} attendus)`);
    if (encaisse != null) {
      if (!d.mode_encaissement) throw unprocessable('Indiquez si le client a payé en espèces ou par Mobile Money');
      if (toCents(encaisse) > reste) throw unprocessable(`Le montant encaissé dépasse le reste à payer (${fromCents(reste)})`);
    }
    await db.query(`UPDATE livraison SET statut = $2, receptionnaire = $3, date_livraison = NOW(), montant_encaisse = $4, mode_encaissement = $5
      WHERE id_livraison = $1`, [l.id_livraison, d.statut, d.receptionnaire, encaisse, encaisse != null ? d.mode_encaissement : null]);
    commentaire = commentaire ?? `Remise à ${d.receptionnaire}, code de confirmation vérifié`
      + (encaisse != null ? ` ; ${encaisse} encaissés (${d.mode_encaissement === 'ESPÈCES' ? 'espèces' : 'Mobile Money'}), à remettre au comptable` : '');
  } else if (d.statut === 'ÉCHEC') {
    if (!commentaire) throw unprocessable('Expliquez la cause de l’échec (absent, adresse introuvable…)');
    await db.query('UPDATE livraison SET statut = $2 WHERE id_livraison = $1', [l.id_livraison, d.statut]);
  }
  await db.query('INSERT INTO livraison_evenement (id_livraison, statut, commentaire, id_utilisateur) VALUES ($1, $2, $3, $4)',
    [l.id_livraison, d.statut, commentaire, idUtilisateur]);
  await journaliser(db, idUtilisateur, `LIVRAISON_${d.statut}`, 'commande', idCommande, { reference: l.reference, commentaire });
  return livraisonDeCommande(db, idCommande);
}

/** Liste des livraisons ; avec idLivreur, seulement celles confiées à ce livreur (sans code ; avec le reste à encaisser). */
export const listeLivraisons = (db: Db, statut: string | null, idLivreur: number | null = null) => many(db, `
  SELECT l.id_livraison, l.reference, l.statut, l.livreur, l.id_livreur, l.date_creation, l.date_expedition, l.date_livraison,
         l.adresse, l.telephone, c.id_commande, c.reference_commande,
         COALESCE(cl.raison_sociale, NULLIF(concat_ws(' ', cl.prenom, cl.nom), ''), 'Client comptoir') AS client,
         (SELECT COALESCE(SUM(quantite), 0)::int FROM ligne_commande lc WHERE lc.id_commande = c.id_commande) AS nb_unites,
         c.mode_paiement_prevu, l.montant_encaisse, l.mode_encaissement,
         COALESCE((SELECT f.montant_ttc - (SELECT COALESCE(SUM(p.montant), 0) FROM paiement p WHERE p.id_facture = f.id_facture AND p.statut = 'VALIDÉ')
                   FROM facture f WHERE f.id_commande = c.id_commande AND f.statut <> 'ANNULÉE'), 0) AS reste_a_payer
  FROM livraison l JOIN commande c USING (id_commande) LEFT JOIN client cl USING (id_client)
  WHERE (($1::varchar IS NULL AND l.statut <> 'LIVRÉE') OR l.statut = $1)
    AND ($2::bigint IS NULL OR l.id_livreur = $2)
  ORDER BY l.date_creation DESC LIMIT 300`, [statut, idLivreur]);

// ---------------------------------------------------------------- Réclamations et retours

export type MotifReclamation = 'ERREUR_PRÉPARATION' | 'PRODUIT_ENDOMMAGÉ' | 'RAPPEL_LOT';

export interface ReclamationInput {
  id_commande: number;
  motif: MotifReclamation;
  description: string;
  lignes: { id_ligne: number; quantite: number }[];
}

/** Quantités déjà réclamées par ligne (réclamations ouvertes ou acceptées). */
async function dejaReclame(db: Db, idCommande: number) {
  const r = await many(db, `
    SELECT lr.id_ligne, SUM(lr.quantite)::int AS q FROM ligne_reclamation lr JOIN reclamation r USING (id_reclamation)
    WHERE r.id_commande = $1 AND r.statut <> 'REFUSÉE' GROUP BY lr.id_ligne`, [idCommande]);
  return new Map(r.map((x) => [Number(x.id_ligne), x.q as number]));
}

export async function ouvrirReclamation(db: Db, idClient: number, d: ReclamationInput, idCompte: number) {
  const c = await one(db, 'SELECT id_commande, statut, id_client FROM commande WHERE id_commande = $1 AND id_client = $2 FOR UPDATE',
    [d.id_commande, idClient]);
  if (!c) throw notFound('Commande introuvable');
  if (['BROUILLON', 'ANNULÉE'].includes(c.statut)) throw conflict('Une réclamation porte sur une commande confirmée');
  const liv = await one(db, 'SELECT statut FROM livraison WHERE id_commande = $1', [d.id_commande]);
  // Un rappel de lot vaut quelle que soit la livraison ; les autres motifs supposent que le colis est arrivé.
  if (d.motif !== 'RAPPEL_LOT' && liv && liv.statut !== 'LIVRÉE') throw conflict('Vous pourrez signaler un problème une fois le colis reçu');
  const lignes = await many(db, 'SELECT id_ligne, quantite FROM ligne_commande WHERE id_commande = $1', [d.id_commande]);
  const parLigne = new Map(lignes.map((l) => [Number(l.id_ligne), l.quantite as number]));
  const deja = await dejaReclame(db, d.id_commande);
  for (const l of d.lignes) {
    const max = parLigne.get(l.id_ligne);
    if (max == null) throw unprocessable('Un produit ne fait pas partie de cette commande');
    const reste = max - (deja.get(l.id_ligne) ?? 0);
    if (l.quantite > reste) throw unprocessable(`Quantité trop élevée : ${reste} unité(s) au plus pour ce produit`);
  }
  const reference = await refs.reclamation(db);
  const r = await one(db, `
    INSERT INTO reclamation (reference, id_commande, id_client, motif, description) VALUES ($1, $2, $3, $4, $5) RETURNING id_reclamation`,
    [reference, d.id_commande, idClient, d.motif, d.description]);
  for (const l of d.lignes) {
    await db.query('INSERT INTO ligne_reclamation (id_reclamation, id_ligne, quantite) VALUES ($1, $2, $3)', [r!.id_reclamation, l.id_ligne, l.quantite]);
  }
  await journaliser(db, idCompte, 'RECLAMATION_OUVERTE', 'reclamation', r!.id_reclamation, { reference, motif: d.motif });
  return detailReclamation(db, r!.id_reclamation);
}

export async function detailReclamation(db: Db, idReclamation: number) {
  const r = await one(db, `
    SELECT r.*, c.reference_commande, cl.code_client, COALESCE(cl.raison_sociale, concat_ws(' ', cl.prenom, cl.nom)) AS client,
           concat_ws(' ', u.prenom, u.nom) AS traite_par
    FROM reclamation r JOIN commande c USING (id_commande) JOIN client cl ON cl.id_client = r.id_client
    LEFT JOIN utilisateur u ON u.id_utilisateur = r.id_traite_par WHERE r.id_reclamation = $1`, [idReclamation]);
  if (!r) throw notFound('Réclamation introuvable');
  r.lignes = await many(db, `
    SELECT lr.id_ligne, lr.quantite, lc.quantite AS quantite_commandee, lc.montant_ligne, p.designation, p.code_produit,
           COALESCE((SELECT json_agg(json_build_object('id_lot', l.id_lot, 'numero_lot', l.numero_lot, 'quantite', a.quantite))
                     FROM affectation_lot a JOIN lot l USING (id_lot) WHERE a.id_ligne = lc.id_ligne), '[]') AS lots
    FROM ligne_reclamation lr JOIN ligne_commande lc USING (id_ligne) JOIN produit p USING (id_produit)
    WHERE lr.id_reclamation = $1 ORDER BY lr.id_ligne`, [idReclamation]);
  return r;
}

export const reclamationsDuClient = (db: Db, idClient: number, idCommande?: number) => many(db, `
  SELECT r.id_reclamation, r.reference, r.id_commande, r.motif, r.description, r.statut, r.reponse, r.reference_avoir, r.montant_avoir,
         r.date_creation, r.date_traitement
  FROM reclamation r WHERE r.id_client = $1 AND ($2::bigint IS NULL OR r.id_commande = $2)
  ORDER BY r.date_creation DESC`, [idClient, idCommande ?? null]);

export const listeReclamations = (db: Db, statut: string | null) => many(db, `
  SELECT r.id_reclamation, r.reference, r.motif, r.statut, r.date_creation, r.montant_avoir, c.id_commande, c.reference_commande,
         COALESCE(cl.raison_sociale, concat_ws(' ', cl.prenom, cl.nom)) AS client
  FROM reclamation r JOIN commande c USING (id_commande) JOIN client cl ON cl.id_client = r.id_client
  WHERE $1::varchar IS NULL OR r.statut = $1 ORDER BY r.date_creation DESC LIMIT 300`, [statut]);

/**
 * Acceptation : avoir égal à la valeur des unités reprises (au prix réellement facturé, remise comprise).
 * Les unités reprises vont en quarantaine (zone « retours et périmés ») et ne reviennent pas dans les lots vendables :
 * elles avaient déjà quitté le stock à la vente, aucun mouvement d'entrée n'est donc créé.
 */
export async function traiterReclamation(db: Db, idReclamation: number, decision: 'ACCEPTÉE' | 'REFUSÉE', reponse: string, idUtilisateur: number) {
  const r = await one(db, 'SELECT * FROM reclamation WHERE id_reclamation = $1 FOR UPDATE', [idReclamation]);
  if (!r) throw notFound('Réclamation introuvable');
  if (r.statut !== 'OUVERTE') throw conflict('Cette réclamation est déjà traitée');
  let referenceAvoir: string | null = null;
  let avoir: number | null = null;
  if (decision === 'ACCEPTÉE') {
    const lignes = await many(db, `
      SELECT lr.quantite, lc.quantite AS qc, lc.montant_ligne FROM ligne_reclamation lr JOIN ligne_commande lc USING (id_ligne)
      WHERE lr.id_reclamation = $1`, [idReclamation]);
    const cents = lignes.reduce((s, l) => s + Math.round((toCents(l.montant_ligne) * l.quantite) / l.qc), 0);
    avoir = fromCents(cents);
    referenceAvoir = await refs.avoir(db);
  }
  await db.query(`
    UPDATE reclamation SET statut = $2, reponse = $3, reference_avoir = $4, montant_avoir = $5, date_traitement = NOW(), id_traite_par = $6
    WHERE id_reclamation = $1`, [idReclamation, decision, reponse, referenceAvoir, avoir, idUtilisateur]);
  await journaliser(db, idUtilisateur, decision === 'ACCEPTÉE' ? 'RECLAMATION_ACCEPTEE' : 'RECLAMATION_REFUSEE', 'reclamation', idReclamation,
    { reference: r.reference, avoir: referenceAvoir, montant: avoir });
  return detailReclamation(db, idReclamation);
}
