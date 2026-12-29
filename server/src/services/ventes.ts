import type { Db } from '../db.js';
import { one, many } from '../db.js';
import { refs } from '../codes.js';
import { badRequest, conflict, notFound, unprocessable } from '../errors.js';
import { montantLigne, somme, toCents, fromCents, ttc } from '../money.js';
import { journaliser } from '../audit.js';
import { enregistrerMouvement } from './stock.js';
import { livraisonDeCommande } from './livraisons.js';

export interface LigneVenteInput { id_produit: number; quantite: number; remise?: number }
export interface VenteInput {
  id_client?: number | null;
  canal?: 'MAGASIN' | 'TELEPHONE' | 'EMAIL' | 'LIVRAISON' | 'EN_LIGNE';
  reference_ordonnance?: string | null;
  prescripteur?: string | null;
  lignes: LigneVenteInput[];
}

const CLASSES_RESERVEES_PRO = ['STUPEFIANT', 'PSYCHOTROPE'];

async function verifierClient(db: Db, idClient: number | null | undefined) {
  if (!idClient) return null;
  const c = await one(db, 'SELECT * FROM client WHERE id_client = $1', [idClient]);
  if (!c) throw notFound('Client introuvable');
  if (!c.compte_actif) throw unprocessable('Le compte de ce client est désactivé');
  return c;
}

/** Le prix vient du référentiel : le poste de vente ne fixe que quantité et remise (le code décide). */
async function preparerLignes(db: Db, lignes: LigneVenteInput[]) {
  if (!lignes.length) throw badRequest('Ajoutez au moins un produit à la vente');
  const out = [];
  for (const l of lignes) {
    const p = await one(db, 'SELECT id_produit, designation, prix_vente, actif FROM produit WHERE id_produit = $1', [l.id_produit]);
    if (!p) throw notFound(`Produit ${l.id_produit} introuvable`);
    if (!p.actif) throw unprocessable(`${p.designation} est désactivé`);
    if (p.prix_vente <= 0) throw unprocessable(`${p.designation} n'a pas de prix de vente`);
    const remise = l.remise ?? 0;
    out.push({ ...l, remise, prix_unitaire: p.prix_vente, montant_ligne: montantLigne(l.quantite, p.prix_vente, remise) });
  }
  return out;
}

async function ecrire(db: Db, idCommande: number, lignes: Awaited<ReturnType<typeof preparerLignes>>) {
  for (const l of lignes)
    await db.query(
      `INSERT INTO ligne_commande (id_commande, id_produit, quantite, prix_unitaire, remise, montant_ligne) VALUES ($1,$2,$3,$4,$5,$6)`,
      [idCommande, l.id_produit, l.quantite, l.prix_unitaire, l.remise, l.montant_ligne],
    );
  await db.query('UPDATE commande SET montant_total = $2, remise_totale = $3 WHERE id_commande = $1',
    [idCommande, somme(lignes.map((l) => l.montant_ligne)), somme(lignes.map((l) => l.remise))]);
}

export async function creerVente(db: Db, input: VenteInput, idVendeur: number) {
  await verifierClient(db, input.id_client);
  const lignes = await preparerLignes(db, input.lignes);
  const ref = await refs.vente(db);
  const c = await one(
    db,
    `INSERT INTO commande (reference_commande, canal, id_client, id_vendeur, reference_ordonnance, prescripteur)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id_commande`,
    [ref, input.canal ?? 'MAGASIN', input.id_client ?? null, idVendeur, input.reference_ordonnance ?? null, input.prescripteur ?? null],
  );
  await ecrire(db, c.id_commande, lignes);
  return detailVente(db, c.id_commande);
}

async function verrouiller(db: Db, idCommande: number) {
  const c = await one(db, 'SELECT * FROM commande WHERE id_commande = $1 FOR UPDATE', [idCommande]);
  if (!c) throw notFound('Vente introuvable');
  return c;
}

export async function modifierVente(db: Db, idCommande: number, input: VenteInput) {
  const c = await verrouiller(db, idCommande);
  if (c.statut !== 'BROUILLON') throw conflict('Seule une vente en brouillon peut être modifiée');
  await verifierClient(db, input.id_client);
  const lignes = await preparerLignes(db, input.lignes);
  await db.query('DELETE FROM ligne_commande WHERE id_commande = $1', [idCommande]);
  await db.query(
    'UPDATE commande SET id_client = $2, canal = $3, reference_ordonnance = $4, prescripteur = $5 WHERE id_commande = $1',
    [idCommande, input.id_client ?? null, input.canal ?? c.canal, input.reference_ordonnance ?? null, input.prescripteur ?? null],
  );
  await ecrire(db, idCommande, lignes);
  return detailVente(db, idCommande);
}

/** Règle 14 : contrôles réglementaires avant validation. */
export function controlesReglementaires(
  commande: { reference_ordonnance: string | null; prescripteur: string | null },
  client: { type_client: string; numero_agrement: string | null; agrement_verifie?: boolean } | null,
  produits: { designation: string; sur_ordonnance: boolean; classe_reglementaire: string | null }[],
): string[] {
  const erreurs: string[] = [];
  // Un agrément déclaré par le client sur la boutique ne compte qu'une fois vérifié par l'équipe.
  const pro = client?.type_client === 'B2B' && !!client.numero_agrement && client.agrement_verifie !== false;
  for (const p of produits) {
    const classe = (p.classe_reglementaire ?? '').toUpperCase();
    if (CLASSES_RESERVEES_PRO.includes(classe)) {
      if (!pro) erreurs.push(`${p.designation} (${classe.toLowerCase()}) : réservé à un client professionnel avec numéro d'agrément`);
    } else if (p.sur_ordonnance && !pro && !(commande.reference_ordonnance && commande.prescripteur)) {
      erreurs.push(`${p.designation} est sur ordonnance : saisissez la référence de l'ordonnance et le prescripteur`);
    }
  }
  return erreurs;
}

/** Proposition FEFO sans rien écrire (aperçu au poste de vente). */
export async function apercuFefo(db: Db, idProduit: number, quantite: number) {
  const lots = await many(
    db,
    `SELECT id_lot, numero_lot, date_peremption, quantite_disponible - quantite_reservee AS libre, code_emplacement
     FROM v_lot WHERE id_produit = $1 AND utilisable ORDER BY date_peremption, id_lot`,
    [idProduit],
  );
  let reste = quantite;
  const affectations = [];
  for (const l of lots) {
    if (reste <= 0) break;
    const q = Math.min(reste, l.libre);
    affectations.push({ ...l, quantite: q });
    reste -= q;
  }
  return { affectations, manquant: Math.max(0, reste), disponible: lots.reduce((a, l) => a + l.libre, 0) };
}

export async function validerVente(db: Db, idCommande: number, idUtilisateur: number) {
  const c = await verrouiller(db, idCommande);
  if (c.statut !== 'BROUILLON') throw conflict(`Cette vente est déjà ${c.statut.toLowerCase()}`);
  const client = await verifierClient(db, c.id_client);
  // Ordre par produit : tous les postes verrouillent les lots dans le même ordre (pas d'interblocage).
  const lignes = await many(
    db,
    `SELECT lc.*, p.designation, p.sur_ordonnance, p.classe_reglementaire, p.actif
     FROM ligne_commande lc JOIN produit p USING (id_produit) WHERE id_commande = $1 ORDER BY lc.id_produit, lc.id_ligne`,
    [idCommande],
  );
  if (!lignes.length) throw unprocessable('La vente ne contient aucun produit');
  const inactif = lignes.find((l) => !l.actif);
  if (inactif) throw unprocessable(`${inactif.designation} est désactivé`);

  const erreurs = controlesReglementaires(c, client, lignes);
  if (erreurs.length) throw unprocessable(erreurs[0], { erreurs });

  const manques = [];
  for (const l of lignes) {
    const lots = await many(
      db,
      `SELECT id_lot, numero_lot, quantite_disponible - quantite_reservee AS libre FROM lot
       WHERE id_produit = $1 AND statut = 'DISPONIBLE' AND date_peremption > CURRENT_DATE
         AND quantite_disponible - quantite_reservee > 0
       ORDER BY date_peremption, id_lot FOR UPDATE`,
      [l.id_produit],
    );
    let reste = l.quantite;
    for (const lot of lots) {
      if (reste <= 0) break;
      const q = Math.min(reste, lot.libre);
      await db.query('INSERT INTO affectation_lot (id_ligne, id_lot, quantite) VALUES ($1,$2,$3)', [l.id_ligne, lot.id_lot, q]);
      await enregistrerMouvement(db, {
        type: 'SORTIE', quantite: q, idLot: lot.id_lot, idUtilisateur, idCommande, motif: `Vente ${c.reference_commande}`,
      });
      reste -= q;
    }
    if (reste > 0) manques.push({ produit: l.designation, demande: l.quantite, disponible: l.quantite - reste });
  }
  if (manques.length) {
    const m = manques[0];
    throw conflict(`Stock utilisable insuffisant pour ${m.produit} : ${m.disponible} disponible(s), ${m.demande} demandé(s)`, { manques });
  }

  const tva = Number((await one(db, `SELECT valeur FROM parametre WHERE cle = 'taux_tva'`))?.valeur ?? 0);
  const numero = await refs.facture(db);
  await db.query(
    `INSERT INTO facture (numero_facture, montant_ht, taux_tva, montant_ttc, id_commande) VALUES ($1,$2,$3,$4,$5)`,
    [numero, c.montant_total, tva, ttc(c.montant_total, tva), idCommande],
  );
  await db.query(`UPDATE commande SET statut = 'VALIDÉE', date_validation = NOW() WHERE id_commande = $1`, [idCommande]);
  await journaliser(db, idUtilisateur, 'VALIDATION_VENTE', 'commande', idCommande);
  return detailVente(db, idCommande);
}

export async function annulerVente(db: Db, idCommande: number, motif: string, idUtilisateur: number) {
  const c = await verrouiller(db, idCommande);
  if (c.statut === 'ANNULÉE') throw conflict('Cette vente est déjà annulée');
  if (['PAYÉE', 'PARTIELLEMENT_PAYÉE'].includes(c.statut))
    throw conflict('Cette vente a des paiements enregistrés : elle ne peut pas être annulée dans le MVP');
  if (c.statut === 'VALIDÉE') {
    // Contre-mouvements RETOUR : l'historique de sortie reste intact (règle 11).
    const affs = await many(
      db,
      `SELECT a.id_lot, SUM(a.quantite)::int AS q FROM affectation_lot a JOIN ligne_commande lc USING (id_ligne)
       WHERE lc.id_commande = $1 GROUP BY a.id_lot ORDER BY a.id_lot`,
      [idCommande],
    );
    for (const a of affs) {
      await one(db, 'SELECT id_lot FROM lot WHERE id_lot = $1 FOR UPDATE', [a.id_lot]);
      await enregistrerMouvement(db, {
        type: 'RETOUR', quantite: a.q, idLot: a.id_lot, idUtilisateur, idCommande,
        motif: `Annulation ${c.reference_commande} : ${motif}`,
      });
    }
    await db.query(`UPDATE facture SET statut = 'ANNULÉE' WHERE id_commande = $1`, [idCommande]);
  }
  await db.query(`UPDATE commande SET statut = 'ANNULÉE' WHERE id_commande = $1`, [idCommande]);
  await journaliser(db, idUtilisateur, 'ANNULATION_VENTE', 'commande', idCommande, { motif });
  return detailVente(db, idCommande);
}

export async function detailVente(db: Db, idCommande: number) {
  const c = await one(
    db,
    `SELECT c.*, u.login AS vendeur, concat_ws(' ', u.prenom, u.nom) AS vendeur_nom,
            cl.code_client, cl.type_client, cl.numero_agrement, cl.adresse AS client_adresse, cl.telephone AS client_telephone,
            COALESCE(cl.raison_sociale, concat_ws(' ', cl.prenom, cl.nom)) AS client
     FROM commande c JOIN utilisateur u ON u.id_utilisateur = c.id_vendeur
     LEFT JOIN client cl ON cl.id_client = c.id_client WHERE c.id_commande = $1`,
    [idCommande],
  );
  if (!c) throw notFound('Vente introuvable');
  c.lignes = await many(
    db,
    `SELECT lc.*, p.code_produit, p.designation, p.sur_ordonnance, p.classe_reglementaire,
            COALESCE(json_agg(json_build_object('id_lot', l.id_lot, 'numero_lot', l.numero_lot, 'date_peremption', l.date_peremption,
                     'quantite', a.quantite) ORDER BY l.date_peremption) FILTER (WHERE a.id_affectation IS NOT NULL), '[]') AS lots
     FROM ligne_commande lc JOIN produit p USING (id_produit)
     LEFT JOIN affectation_lot a ON a.id_ligne = lc.id_ligne LEFT JOIN lot l ON l.id_lot = a.id_lot
     WHERE lc.id_commande = $1 GROUP BY lc.id_ligne, p.id_produit ORDER BY lc.id_ligne`,
    [idCommande],
  );
  c.facture = await one(db, 'SELECT * FROM facture WHERE id_commande = $1', [idCommande]);
  c.paiements = c.facture
    ? await many(db, `SELECT pa.*, u.login FROM paiement pa JOIN utilisateur u USING (id_utilisateur) WHERE id_facture = $1 ORDER BY date_paiement`, [c.facture.id_facture])
    : [];
  const paye = somme(c.paiements.filter((p: any) => p.statut === 'VALIDÉ').map((p: any) => p.montant));
  c.montant_paye = paye;
  c.reste_a_payer = c.facture && c.facture.statut !== 'ANNULÉE' ? fromCents(toCents(c.facture.montant_ttc) - toCents(paye)) : 0;
  c.livraison = await livraisonDeCommande(db, idCommande);
  c.reclamations = await many(db, `
    SELECT id_reclamation, reference, motif, statut, reponse, date_creation, reference_avoir, montant_avoir
    FROM reclamation WHERE id_commande = $1 ORDER BY date_creation`, [idCommande]);
  return c;
}

// ---------------------------------------------------------------- Paiements

export interface PaiementInput { id_facture: number; montant: number; mode: string; reference_externe?: string | null }

export async function enregistrerPaiement(db: Db, input: PaiementInput, idUtilisateur: number) {
  const f = await one(db, 'SELECT * FROM facture WHERE id_facture = $1 FOR UPDATE', [input.id_facture]);
  if (!f) throw notFound('Facture introuvable');
  if (f.statut === 'ANNULÉE') throw conflict('Cette facture est annulée');
  if (f.statut === 'PAYÉE') throw conflict('Cette facture est déjà soldée');
  const deja = Number((await one(db, `SELECT COALESCE(SUM(montant),0) AS s FROM paiement WHERE id_facture = $1 AND statut = 'VALIDÉ'`, [f.id_facture])).s);
  const reste = toCents(f.montant_ttc) - toCents(deja);
  if (toCents(input.montant) > reste)
    throw unprocessable(`Le montant dépasse le reste à payer (${fromCents(reste).toFixed(2)})`);
  const ref = await refs.paiement(db);
  const p = await one(
    db,
    `INSERT INTO paiement (reference_paiement, montant, mode, reference_externe, id_facture, id_utilisateur)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [ref, input.montant, input.mode, input.reference_externe ?? null, f.id_facture, idUtilisateur],
  );
  const solde = toCents(input.montant) === reste;
  await db.query('UPDATE facture SET statut = $2 WHERE id_facture = $1', [f.id_facture, solde ? 'PAYÉE' : 'PARTIELLEMENT_PAYÉE']);
  await db.query('UPDATE commande SET statut = $2 WHERE id_commande = $1', [f.id_commande, solde ? 'PAYÉE' : 'PARTIELLEMENT_PAYÉE']);
  await journaliser(db, idUtilisateur, 'PAIEMENT_ENREGISTRE', 'commande', f.id_commande,
    { reference: ref, montant: input.montant, mode: input.mode, reference_externe: input.reference_externe ?? null });
  return p;
}

/**
 * Annule un paiement saisi par erreur (responsable seulement) : le paiement reste visible, marqué annulé,
 * et la facture comme la vente reviennent à l'état que donnent les paiements restants.
 */
export async function annulerPaiement(db: Db, idPaiement: number, motif: string, idUtilisateur: number) {
  const p = await one(db, 'SELECT * FROM paiement WHERE id_paiement = $1 FOR UPDATE', [idPaiement]);
  if (!p) throw notFound('Paiement introuvable');
  if (p.statut === 'ANNULÉ') throw conflict('Ce paiement est déjà annulé');
  const f = await one(db, 'SELECT * FROM facture WHERE id_facture = $1 FOR UPDATE', [p.id_facture]);
  if (f.statut === 'ANNULÉE') throw conflict('La facture de ce paiement est annulée');
  await db.query(`UPDATE paiement SET statut = 'ANNULÉ', motif_annulation = $2, date_annulation = NOW(), id_annule_par = $3 WHERE id_paiement = $1`,
    [idPaiement, motif, idUtilisateur]);
  const reste = Number((await one(db, `SELECT COALESCE(SUM(montant),0) AS s FROM paiement WHERE id_facture = $1 AND statut = 'VALIDÉ'`, [f.id_facture])).s);
  const paye = toCents(reste);
  const statutFacture = paye === 0 ? 'ÉMISE' : paye >= toCents(f.montant_ttc) ? 'PAYÉE' : 'PARTIELLEMENT_PAYÉE';
  const statutVente = paye === 0 ? 'VALIDÉE' : statutFacture;
  await db.query('UPDATE facture SET statut = $2 WHERE id_facture = $1', [f.id_facture, statutFacture]);
  await db.query('UPDATE commande SET statut = $2 WHERE id_commande = $1', [f.id_commande, statutVente]);
  await journaliser(db, idUtilisateur, 'PAIEMENT_ANNULE', 'commande', f.id_commande,
    { reference: p.reference_paiement, montant: p.montant, mode: p.mode, motif });
  return one(db, 'SELECT * FROM paiement WHERE id_paiement = $1', [idPaiement]);
}

// ---------------------------------------------------------------- Argent encaissé par les livreurs

/** Paiements à la livraison encaissés par un livreur et pas encore remis au comptable. */
export const aRemettreParLivreurs = (db: Db) => many(db, `
  SELECT l.id_livraison, l.reference, l.montant_encaisse, l.mode_encaissement, l.date_livraison, l.livreur, l.id_livreur,
         c.id_commande, c.reference_commande, f.id_facture, f.numero_facture,
         COALESCE(cl.raison_sociale, NULLIF(concat_ws(' ', cl.prenom, cl.nom), ''), 'Client comptoir') AS client
  FROM livraison l JOIN commande c USING (id_commande) JOIN facture f ON f.id_commande = c.id_commande AND f.statut <> 'ANNULÉE'
  LEFT JOIN client cl ON cl.id_client = c.id_client
  WHERE l.montant_encaisse IS NOT NULL AND l.id_paiement_remise IS NULL
  ORDER BY l.livreur, l.date_livraison`);

/** Le comptable reçoit l'argent du livreur : le paiement est enregistré (montant réellement reçu, écart tracé). */
export async function confirmerRemiseLivreur(db: Db, idLivraison: number, montantRecu: number | null, idUtilisateur: number) {
  const l = await one(db, 'SELECT * FROM livraison WHERE id_livraison = $1 FOR UPDATE', [idLivraison]);
  if (!l || l.montant_encaisse == null) throw notFound('Aucun encaissement de livreur sur cette livraison');
  if (l.id_paiement_remise) throw conflict('Cet encaissement a déjà été remis au comptable');
  const f = await one(db, `SELECT id_facture FROM facture WHERE id_commande = $1 AND statut <> 'ANNULÉE'`, [l.id_commande]);
  if (!f) throw conflict('La facture de cette vente est annulée');
  const declare = Number(l.montant_encaisse);
  const montant = montantRecu ?? declare;
  const p = await enregistrerPaiement(db, { id_facture: f.id_facture, montant, mode: l.mode_encaissement, reference_externe: l.reference }, idUtilisateur);
  await db.query('UPDATE livraison SET id_paiement_remise = $2, date_remise_comptable = NOW() WHERE id_livraison = $1', [idLivraison, p.id_paiement]);
  if (toCents(montant) !== toCents(declare))
    await journaliser(db, idUtilisateur, 'ECART_REMISE_LIVREUR', 'commande', l.id_commande, { livraison: l.reference, declare, recu: montant, livreur: l.livreur });
  return p;
}
