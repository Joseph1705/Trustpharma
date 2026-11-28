# TrustPharma — MVP

Application de gestion pour un grossiste pharmaceutique, construite d’après le document
de conception « TrustPharma — Document de conception du MVP » v1.0 (21 novembre 2026).

**Cycle couvert :** Fournisseur → Bon de commande → Réception → Lot/Stock → Vente → Facture/Paiement → Tableau de bord.

![Tableau de bord](docs/screenshots/02-tableau-de-bord.png)

## Ce que fait l’application

| Module | Fonctionnalités |
|---|---|
| Utilisateurs et rôles | Connexion (cookie httpOnly, mots de passe hachés bcrypt, limitation des tentatives), 5 rôles : Administrateur, Responsable achats, Magasinier, Vendeur, Responsable. Droits vérifiés côté serveur. |
| Référentiel | Catégories (ANL, ATB…), formes (CP, GE…), laboratoires, produits. Code `CAT-MOLE-DOSE-FORME[-VAR]` généré par le serveur et **figé** (trigger PostgreSQL). |
| Fournisseurs | Code `FOU-NOM-NN`, association produit–fournisseur avec prix d’achat de référence. |
| Clients | `CLI-B2B-NNNN` (officines, n° d’agrément) et `CLI-B2C-NNNN`. |
| Achats | Bons `ACH-AAAA-NNNN` : brouillon → validé → reçu en partie → reçu ; annulation motivée. |
| Réceptions | Réceptions partielles, plusieurs lots par ligne, refus motivés, quarantaine, compléter un lot existant. Lots `LOT-AAMM-NNN`. Refus des lots déjà périmés et du stockage hors froid pour les produits 2–8 °C. |
| Stock | Fiche de lot avec traçabilité complète (fournisseur, réception, mouvements, **clients destinataires pour un rappel**), changement de statut, ajustement, destruction, transfert, étiquette PDF Code 128. Passage automatique au statut PÉRIMÉ. |
| Ventes | Ventes `VEN-AAAA-NNNNN`, prix fixés par le serveur, **prélèvement FEFO automatique** sur plusieurs lots avec aperçu en direct, contrôles ordonnance / stupéfiants, annulation par contre-mouvements. |
| Factures et paiements | Facture `FAC-AAAA-NNNNN` émise à la validation (PDF avec lots), paiements partiels (`PAY-AAAA-NNNNN`), espèces, Mobile Money, virement, carte (saisie manuelle). Trop-perçu refusé. |
| Tableau de bord | Chiffre d’affaires, ventes, panier moyen, valeur du stock, CA par jour, produits les plus vendus, produits sous le seuil, lots proches de la péremption, lots retirés de la vente, ventes et réceptions récentes. |
| Scan | Barre de recherche globale : un code lot, produit, GTIN, vente, facture, achat, client ou fournisseur ouvre directement sa fiche. |

## Garanties en base de données (règles de gestion)

- Les codes métier (produit, lot, fournisseur, client, achat, vente, facture) **ne peuvent pas être modifiés** : trigger `interdire_modif_code`.
- `mouvement_stock`, `affectation_lot` et `journal_audit` sont **immuables** : toute mise à jour ou suppression est refusée ; on corrige par contre-mouvement (règle 11).
- Les références sont générées par un compteur atomique (`INSERT … ON CONFLICT … RETURNING`), sans collision même en parallèle (testé).
- Les quantités ne peuvent pas devenir négatives (contraintes CHECK + verrous `FOR UPDATE` dans un ordre fixe pour éviter les interblocages).
- Montants en `NUMERIC`, calculés en centimes entiers côté serveur.

## Démarrer en développement

Prérequis : Node.js 22+, PostgreSQL 16.

```bash
npm run install:all
```

```bash
createdb trustpharma   # ou via psql : CREATE DATABASE trustpharma;
```

```bash
cd server && DATABASE_URL=postgresql://user:motdepasse@localhost:5432/trustpharma npm run seed -- --reset
```

```bash
cd server && DATABASE_URL=postgresql://user:motdepasse@localhost:5432/trustpharma npm run dev
```

```bash
cd web && VITE_DEMO=true npm run dev
```

Ouvrir http://localhost:5173. Comptes de démonstration : `admin`, `achats`, `magasin`, `vendeur`, `direction`,
mot de passe `TrustPharma2026!` (démo uniquement ; changez-le via `SEED_PASSWORD`). Toutes les données de démonstration sont fictives.

## Tests

```bash
cd server && TP_TEST_DATABASE_URL=postgresql://user:motdepasse@localhost:5432/trustpharma_test npm test
```

31 tests sur une vraie base PostgreSQL (la base de test est vidée à chaque exécution) : codification, recherche par code, scénario end-to-end
de la section 9, FEFO, ordonnances, lots bloqués/rappelés/périmés, stock insuffisant sans écriture partielle,
annulation par contre-mouvements, immuabilité, références parallèles, validations concurrentes.

Parcours dans l’interface (Playwright ; démo chargée, API et interface lancées) :

```bash
node e2e/parcours.cjs
```

## Production

```bash
cp .env.example .env
```

Renseigner `POSTGRES_PASSWORD` et `JWT_SECRET` (32 caractères aléatoires ou plus) dans `.env`, puis :

```bash
docker compose up -d --build
```

L’API sert aussi l’interface sur le port 4000. Les migrations s’appliquent au démarrage. Placer un reverse proxy HTTPS
devant et mettre `COOKIE_SECURE=true`.

## Hypothèses à confirmer (section 11 du document)

Voir `docs/plans/2026-11-25-trustpharma-mvp.md`. En résumé : prix de vente unique par produit, valorisation au coût
d’achat réel du lot, devise CDF et TVA 0 % par défaut (modifiables), numéro de lot fabricant conservé, ordonnance exigée
pour un client non agréé, stupéfiants réservés aux officines agréées, transfert du lot entier, factures marquées
« Document non fiscal ».

## Captures d’écran

Toutes dans [`docs/screenshots/`](docs/screenshots) : connexion, tableau de bord, produits, fiche produit, lots,
traçabilité d’un lot, mouvements, bon de commande, saisie de réception, nouvelle vente avec aperçu FEFO, vente et facture,
ventes, clients, fournisseurs, référentiels, utilisateurs, et deux vues mobiles.
