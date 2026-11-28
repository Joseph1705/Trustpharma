import type { Db } from '../db.js';
import { one, many } from '../db.js';

const VENDUES = `('VALIDÉE','PAYÉE','PARTIELLEMENT_PAYÉE')`;

export async function tableauDeBord(db: Db, du: string, au: string) {
  const jours = Number((await one(db, `SELECT valeur FROM parametre WHERE cle = 'jours_alerte_peremption'`))?.valeur ?? 90);
  const periode = [du, au];
  const [kpi, parJour, recentes, sousSeuil, peremption, receptions, stock, topProduits, statutsLots] = await Promise.all([
    one(db, `SELECT COALESCE(SUM(montant_total),0)::numeric(14,2) AS chiffre_affaires, COUNT(*)::int AS nb_ventes,
                    COALESCE(AVG(montant_total),0)::numeric(14,2) AS panier_moyen
             FROM commande WHERE statut IN ${VENDUES} AND date_commande::date BETWEEN $1 AND $2`, periode),
    many(db, `SELECT to_char(d, 'YYYY-MM-DD') AS jour, COALESCE(SUM(c.montant_total),0)::numeric(14,2) AS chiffre_affaires,
                     COUNT(c.id_commande)::int AS nb_ventes
              FROM generate_series($1::date, $2::date, '1 day') d
              LEFT JOIN commande c ON c.date_commande::date = d::date AND c.statut IN ${VENDUES}
              GROUP BY d ORDER BY d`, periode),
    many(db, `SELECT c.id_commande, c.reference_commande, c.date_commande, c.statut, c.montant_total,
                     COALESCE(cl.raison_sociale, NULLIF(concat_ws(' ', cl.prenom, cl.nom), ''), 'Client comptoir') AS client
              FROM commande c LEFT JOIN client cl USING (id_client) ORDER BY c.date_commande DESC, c.id_commande DESC LIMIT 8`),
    many(db, `SELECT * FROM v_stock_produit WHERE actif AND stock_utilisable <= GREATEST(seuil_min, COALESCE(seuil_reappro, 0))
              ORDER BY stock_utilisable::float / NULLIF(GREATEST(seuil_min, COALESCE(seuil_reappro,0)),0) NULLS FIRST, designation LIMIT 20`),
    many(db, `SELECT id_lot, numero_lot, code_produit, designation, date_peremption, jours_avant_peremption, quantite_disponible,
                     statut, code_emplacement
              FROM v_lot WHERE quantite_disponible > 0 AND statut IN ('DISPONIBLE','QUARANTAINE','BLOQUÉ')
                AND jours_avant_peremption <= $1 ORDER BY date_peremption LIMIT 20`, [jours]),
    many(db, `SELECT r.id_reception, r.reference_reception, r.date_reception, bc.reference_bc, f.raison_sociale,
                     (SELECT COALESCE(SUM(quantite_recue),0)::int FROM ligne_reception WHERE id_reception = r.id_reception) AS unites
              FROM reception r JOIN bon_commande bc USING (id_bc) JOIN fournisseur f USING (id_fournisseur)
              ORDER BY r.date_reception DESC LIMIT 6`),
    one(db, `SELECT COALESCE(SUM(valeur_stock),0)::numeric(14,2) AS valeur_stock,
                    COALESCE(SUM(stock_utilisable),0)::int AS unites_utilisables,
                    COUNT(*) FILTER (WHERE actif)::int AS nb_produits FROM v_stock_produit`),
    many(db, `SELECT p.code_produit, p.designation, SUM(lc.quantite)::int AS quantite, SUM(lc.montant_ligne)::numeric(14,2) AS chiffre_affaires
              FROM ligne_commande lc JOIN commande c USING (id_commande) JOIN produit p USING (id_produit)
              WHERE c.statut IN ${VENDUES} AND c.date_commande::date BETWEEN $1 AND $2
              GROUP BY p.id_produit ORDER BY chiffre_affaires DESC LIMIT 5`, periode),
    many(db, `SELECT statut, COUNT(*)::int AS nb, SUM(quantite_disponible)::int AS unites FROM lot
              WHERE quantite_disponible > 0 GROUP BY statut ORDER BY statut`),
  ]);
  return {
    periode: { du, au }, jours_alerte_peremption: jours, kpi, par_jour: parJour, ventes_recentes: recentes,
    produits_sous_seuil: sousSeuil, lots_proches_peremption: peremption, receptions_recentes: receptions,
    stock, top_produits: topProduits, statuts_lots: statutsLots,
    methode_valorisation: "Coût d'achat réel de chaque lot (hors lots périmés ou rappelés)",
  };
}
