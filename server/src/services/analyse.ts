import type { Db } from '../db.js';
import { many } from '../db.js';

/**
 * Analyse des stocks (énoncé, parties III-B et IV), calculée en direct sur les données du système :
 * classification ABC, rotation, couverture, quantité économique (Wilson), point de commande, ruptures et surstocks.
 * Mêmes formules que le rapport (chapitre 3.2).
 */
export interface Hypotheses {
  jours: number;            // période d'observation des ventes
  cout_commande: number;    // coût de passation d'une commande (u.m.)
  taux_possession: number;  // coût de possession annuel, en part de la valeur du stock
  seuil_a: number;          // % cumulé du CA qui ferme la classe A
  seuil_b: number;          // % cumulé du CA qui ferme la classe B
  delai_defaut: number;     // délai d'approvisionnement si aucun n'est connu (jours)
}

export const HYPOTHESES_DEFAUT: Hypotheses = {
  jours: 365, cout_commande: 10_000, taux_possession: 0.2, seuil_a: 80, seuil_b: 95, delai_defaut: 7,
};

export async function analyseStock(db: Db, h: Hypotheses) {
  const lignes = await many(db, `
    WITH ventes AS (
      SELECT lc.id_produit, SUM(a.quantite)::int AS qte,
             SUM(lc.montant_ligne * a.quantite / lc.quantite) AS ca,
             SUM(a.quantite * l.prix_achat_unitaire) AS cout
      FROM commande c JOIN ligne_commande lc USING (id_commande)
      JOIN affectation_lot a ON a.id_ligne = lc.id_ligne JOIN lot l ON l.id_lot = a.id_lot
      WHERE c.statut IN ('VALIDÉE','PARTIELLEMENT_PAYÉE','PAYÉE')
        AND c.date_validation >= NOW() - make_interval(days => $1)
      GROUP BY lc.id_produit
    ), stock AS (
      SELECT id_produit,
             SUM(quantite_disponible) FILTER (WHERE statut = 'DISPONIBLE' AND date_peremption > CURRENT_DATE)::int AS dispo,
             SUM(quantite_disponible) FILTER (WHERE statut <> 'DISPONIBLE' OR date_peremption <= CURRENT_DATE)::int AS bloque,
             SUM(quantite_disponible * prix_achat_unitaire) AS valeur,
             SUM(quantite_disponible * prix_achat_unitaire) FILTER (WHERE date_peremption <= CURRENT_DATE OR statut = 'PÉRIMÉ') AS valeur_perimee,
             MIN(date_peremption) FILTER (WHERE quantite_disponible > 0 AND statut = 'DISPONIBLE' AND date_peremption > CURRENT_DATE) AS prochaine_peremption
      FROM lot GROUP BY id_produit
    ), delai AS (
      SELECT pf.id_produit, MIN(COALESCE(pf.delai_livraison_jours, f.delai_livraison_jours)) AS jours
      FROM produit_fournisseur pf JOIN fournisseur f USING (id_fournisseur) GROUP BY pf.id_produit
    )
    SELECT p.id_produit, p.code_produit, p.designation, cat.libelle AS categorie, p.seuil_min, p.stock_securite,
           COALESCE(v.qte, 0) AS qte_vendue, COALESCE(v.ca, 0)::float AS ca, COALESCE(v.cout, 0)::float AS cout_ventes,
           COALESCE(s.dispo, 0) AS stock_disponible, COALESCE(s.bloque, 0) AS stock_bloque,
           COALESCE(s.valeur, 0)::float AS valeur_stock, COALESCE(s.valeur_perimee, 0)::float AS valeur_perimee,
           s.prochaine_peremption, d.jours AS delai,
           (SELECT AVG(l.prix_achat_unitaire)::float FROM lot l WHERE l.id_produit = p.id_produit AND l.prix_achat_unitaire > 0) AS cout_unitaire
    FROM produit p JOIN categorie cat USING (id_categorie)
    LEFT JOIN ventes v USING (id_produit) LEFT JOIN stock s USING (id_produit) LEFT JOIN delai d USING (id_produit)
    WHERE p.actif
    ORDER BY COALESCE(v.ca, 0) DESC, p.designation`, [h.jours]);

  const caTotal = lignes.reduce((s, l) => s + l.ca, 0);
  const an = 365 / h.jours; // ramène la période à une année
  let cumul = 0;
  const produits = lignes.map((l) => {
    cumul += l.ca;
    const partCumulee = caTotal > 0 ? (cumul / caTotal) * 100 : 0;
    const partAvant = caTotal > 0 ? ((cumul - l.ca) / caTotal) * 100 : 0;
    // Même règle que le rapport : A tant que le CA cumulé ne dépasse pas 80 % (le premier produit est toujours A), B jusqu'à 95 %.
    const classe = l.ca <= 0 ? 'C' : partCumulee <= h.seuil_a || partAvant === 0 ? 'A' : partCumulee <= h.seuil_b ? 'B' : 'C';
    const demandeAn = l.qte_vendue * an;
    const demandeJour = demandeAn / 365;
    const rotation = l.valeur_stock > 0 ? (l.cout_ventes * an) / l.valeur_stock : null;
    const couverture = demandeJour > 0 ? l.stock_disponible / demandeJour : null;
    const cu = l.cout_unitaire ?? 0;
    const qEco = demandeAn > 0 && cu > 0 ? Math.round(Math.sqrt((2 * demandeAn * h.cout_commande) / (h.taux_possession * cu))) : null;
    const delai = l.delai ?? h.delai_defaut;
    const securite = l.stock_securite ?? l.seuil_min ?? 0;
    const pointCommande = Math.ceil(demandeJour * delai + securite);
    const situation =
      l.stock_disponible <= 0 ? 'RUPTURE'
        : l.stock_disponible <= pointCommande ? 'A_COMMANDER'
          : couverture != null && couverture > 365 ? 'SURSTOCK'
            : demandeJour === 0 && l.stock_disponible > 0 ? 'SANS_VENTE'
              : 'NORMAL';
    return {
      ...l, part_cumulee: partCumulee, classe, demande_annuelle: demandeAn, rotation, couverture_jours: couverture,
      quantite_economique: qEco, delai_jours: delai, point_commande: pointCommande, situation,
      cout_possession: l.valeur_stock * h.taux_possession,
    };
  });

  const valeur = produits.reduce((s, p) => s + p.valeur_stock, 0);
  const coutVentes = produits.reduce((s, p) => s + p.cout_ventes, 0);
  const compte = (c: string) => produits.filter((p) => p.situation === c).length;
  const parClasse = ['A', 'B', 'C'].map((c) => {
    const x = produits.filter((p) => p.classe === c);
    return { classe: c, produits: x.length, ca: x.reduce((s, p) => s + p.ca, 0), part_ca: caTotal ? (x.reduce((s, p) => s + p.ca, 0) / caTotal) * 100 : 0 };
  });
  return {
    hypotheses: h,
    synthese: {
      ca: caTotal, marge: caTotal - coutVentes, cout_ventes: coutVentes, valeur_stock: valeur,
      valeur_perimee: produits.reduce((s, p) => s + p.valeur_perimee, 0),
      rotation: valeur > 0 ? (coutVentes * an) / valeur : null,
      couverture_jours: coutVentes > 0 ? (valeur / (coutVentes * an)) * 365 : null,
      cout_possession: valeur * h.taux_possession,
      ruptures: compte('RUPTURE'), a_commander: compte('A_COMMANDER'), surstocks: compte('SURSTOCK'), sans_vente: compte('SANS_VENTE'),
      par_classe: parClasse,
    },
    produits,
  };
}
