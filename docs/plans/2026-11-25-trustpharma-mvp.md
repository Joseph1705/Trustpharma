# Plan — TrustPharma MVP

Source : `TrustPharma_MVP_BDD.md` v1.0 (21 novembre 2026).
Construit de nuit à la demande du fondateur (« build this app, done and pushed by morning »),
sans séance de brainstorming préalable : ce plan est à relire au réveil.

## Emplacement

Application à la racine du dépôt TrustPharma (déplacée depuis le dépôt Akili Harness le 28 novembre 2026).

- `trustpharma/server` : Node.js + Express + TypeScript, PostgreSQL (`pg`), zod, JWT en cookie httpOnly, bcrypt, PDF (pdfkit + bwip-js Code 128).
- `trustpharma/web` : React + Vite + TypeScript + Tailwind CSS + Recharts.
- Tests : vitest + supertest sur une vraie base PostgreSQL (`TP_TEST_DATABASE_URL`).

## Étapes

1. Schéma SQL fidèle à la section 5, plus les extensions listées plus bas. Triggers : codes métier figés, mouvements de stock non modifiables et non supprimables.
2. Générateur de références atomique (table `compteur`, `INSERT … ON CONFLICT … RETURNING`).
3. Services métier écrits test d'abord : codes, achats, réceptions, stock et lots, ventes (FEFO), factures, paiements, tableau de bord.
4. API REST avec droits par rôle.
5. Interface : tableau de bord, référentiels, fournisseurs, clients, achats, réceptions, stock, traçabilité, ventes, paiements, utilisateurs.
6. Données fictives de démonstration (règle 4), captures d'écran Playwright, Docker Compose, README.

## Hypothèses prises (à confirmer : section 11 du document)

| Point | Choix provisoire |
|---|---|
| Prix de vente | Colonne `produit.prix_vente`, fixée côté serveur (le client ne fournit que quantité et remise). |
| Valorisation du stock | Coût d'achat réel du lot (`lot.prix_achat_unitaire`, repris de la ligne de bon de commande). |
| Devise / taxes | Table `parametre` : devise `CDF`, TVA `0 %` par défaut, modifiables par l'administrateur. Factures marquées « Document non fiscal ». |
| Numéro de lot fabricant | Conservé dans `lot.numero_lot_fabricant` (recommandation section 11). |
| Ordonnance | Produit `sur_ordonnance` : vente refusée sans client B2B agréé (n° d'agrément) ou référence d'ordonnance saisie. Classe `STUPEFIANT` : client B2B agréé obligatoire. |
| Ajustements | Colonne `mouvement_stock.sens` (+1 / −1) car la quantité est toujours positive. |
| Transferts | Lot entier déplacé ; mouvement `TRANSFERT` avec emplacements source et destination. |
| Lot `NNN` | Au moins 3 chiffres ; au-delà de 999 lots dans un mois, le numéro passe à 4 chiffres plutôt que de bloquer. |
| Péremption | Un lot dont la date est atteinte n'est jamais utilisable ; il passe au statut `PÉRIMÉ` au démarrage du serveur, puis chaque heure. |
| Annulation de vente | Possible tant qu'aucun paiement n'est enregistré : contre-mouvements `RETOUR`, facture `ANNULÉE`. |
| Suppression | Pas de suppression : désactivation (`actif = false`). |
