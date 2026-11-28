-- Vues de calcul (section 8 : pas de table de tableau de bord)

-- Un lot est utilisable s'il est DISPONIBLE, non périmé et a du stock libre (règles 4 et 5).
CREATE VIEW v_lot AS
SELECT l.*,
       (l.quantite_disponible - l.quantite_reservee) AS quantite_libre,
       (l.statut = 'DISPONIBLE' AND l.date_peremption > CURRENT_DATE
         AND l.quantite_disponible - l.quantite_reservee > 0) AS utilisable,
       (l.date_peremption - CURRENT_DATE) AS jours_avant_peremption,
       p.code_produit, p.designation, e.code_emplacement, en.code_entrepot
FROM lot l
JOIN produit p ON p.id_produit = l.id_produit
LEFT JOIN emplacement e ON e.id_emplacement = l.id_emplacement
LEFT JOIN entrepot en ON en.id_entrepot = e.id_entrepot;

CREATE VIEW v_stock_produit AS
SELECT p.id_produit, p.code_produit, p.designation, p.seuil_min, p.seuil_reappro, p.stock_securite,
       p.prix_vente, p.actif, c.code_categorie, c.libelle AS categorie, f.code_forme,
       COALESCE(SUM(l.quantite_disponible), 0)::int AS stock_physique,
       COALESCE(SUM(l.quantite_disponible - l.quantite_reservee)
         FILTER (WHERE l.statut = 'DISPONIBLE' AND l.date_peremption > CURRENT_DATE), 0)::int AS stock_utilisable,
       COALESCE(SUM(l.quantite_disponible * l.prix_achat_unitaire)
         FILTER (WHERE l.statut NOT IN ('PÉRIMÉ','RAPPELÉ') AND l.date_peremption > CURRENT_DATE), 0)::numeric(14,2) AS valeur_stock,
       MIN(l.date_peremption) FILTER (WHERE l.statut = 'DISPONIBLE' AND l.quantite_disponible > 0
         AND l.date_peremption > CURRENT_DATE) AS prochaine_peremption,
       COUNT(l.id_lot) FILTER (WHERE l.quantite_disponible > 0)::int AS nb_lots
FROM produit p
JOIN categorie c ON c.id_categorie = p.id_categorie
JOIN forme_pharmaceutique f ON f.id_forme = p.id_forme
LEFT JOIN lot l ON l.id_produit = p.id_produit
GROUP BY p.id_produit, c.code_categorie, c.libelle, f.code_forme;
