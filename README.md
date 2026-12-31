# TrustPharma — MVP

Application de gestion pour un grossiste pharmaceutique, construite d’après le document
de conception « TrustPharma — Document de conception du MVP » v1.0 (21 novembre 2026).

**Cycle couvert :** Fournisseur → Bon de commande → Réception → Lot/Stock → Vente → Facture/Paiement → Tableau de bord.

![Tableau de bord](docs/screenshots/02-tableau-de-bord.png)

## Ce que fait l’application

| Module | Fonctionnalités |
|---|---|
| Utilisateurs et rôles | Connexion (cookie httpOnly, mots de passe hachés bcrypt, limitation des tentatives), 7 rôles : Administrateur, Responsable achats, Magasinier, Livreur, Comptable, Vendeur, Responsable. Droits vérifiés côté serveur. |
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

## Boutique en ligne

Application séparée (`boutique/`), servie par la même API sous **`/boutique/`** et reliée à la gestion par l’API publique
`/api/boutique/*`. Elle ne lit et n’écrit que dans les tables de gestion : pas de copie du catalogue ni des clients.

| Côté client | Côté gestion |
|---|---|
| Catalogue : produits actifs avec prix, image, disponibilité réelle (quantité affichée plafonnée à 500) | Les produits viennent du référentiel ; l’image se choisit à la création ou à la modification du produit |
| Compte particulier (B2C) ou professionnel (B2B, n° d’agrément) : e-mail + mot de passe | Le compte est une fiche `client` ordinaire (`CLI-B2C-…`, `CLI-B2B-…`) |
| Panier, commande avec adresse et téléphone de livraison | La commande devient une **vente `EN_LIGNE` en brouillon**, signée par le compte technique `boutique-en-ligne` (désactivé) |
| Ordonnance (référence + prescripteur) exigée pour les produits sur ordonnance ; stupéfiants réservés aux officines agréées | Mêmes contrôles que la vente au comptoir (règle 14) ; stock vérifié à la commande |
| Suivi : reçue → confirmée et facturée → payée ; facture PDF ; annulation tant que non confirmée | « Valider et facturer » prélève les lots en FEFO et émet la facture ; filtre « Boutique en ligne » dans Ventes |
| Paiement : à la livraison, Mobile Money ou virement (n° de transaction déclaré) | Le comptable vérifie la transaction puis enregistre le paiement (mode et référence préremplis) |

Le paiement en ligne n’est **pas** relié à un opérateur (Mobile Money, carte) : il faudrait un contrat et des identifiants
marchands. Le client déclare sa référence, le comptable la contrôle. Sessions client et personnel sont séparées (cookies et jetons distincts) ;
connexion et inscription limitées en tentatives. Images : JPEG, PNG ou WebP, 2 Mo maximum, type vérifié sur les octets, stockées en base
(table `produit_image`, incluses dans les sauvegardes).

En développement : `npm run dev:boutique` puis http://localhost:5174/boutique/ (API sur le port 4000).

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

Ouvrir http://localhost:5173. Comptes de démonstration : `admin`, `achats`, `magasin`, `livreur`, `compta`, `vendeur`, `direction`,
mot de passe `TrustPharma2026!` (démo uniquement ; changez-le via `SEED_PASSWORD`). Toutes les données de démonstration sont fictives.

## Tests

```bash
cd server && TP_TEST_DATABASE_URL=postgresql://user:motdepasse@localhost:5432/trustpharma_test npm test
```

52 tests sur une vraie base PostgreSQL (la base de test est vidée à chaque exécution) : codification, recherche par code, scénario end-to-end
de la section 9, FEFO, ordonnances, lots bloqués/rappelés/périmés, stock insuffisant sans écriture partielle,
annulation par contre-mouvements, immuabilité, références parallèles, validations concurrentes,
entrepôts, images produit, boutique en ligne (comptes, catalogue, commande, contrôles, cloisonnement entre clients), livraisons et réclamations.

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

### Démo en ligne gratuite (Render + Neon)

1. [Neon](https://neon.com) : créer un projet PostgreSQL 16 (région Francfort) et copier l’adresse de connexion **directe** (sans `-pooler`).
2. [Render](https://render.com) : **New > Blueprint**, choisir ce dépôt (`render.yaml` est détecté), puis saisir `DATABASE_URL`
   (adresse Neon) et `SEED_PASSWORD` (mot de passe des comptes de test, 10 caractères minimum, à ne pas écrire dans Git).
3. Au premier démarrage, les tables et les données de démonstration se créent seules. Elles ne sont jamais rechargées ensuite.

L’offre gratuite met l’application en veille après 15 minutes sans visite : la première page met alors environ une minute à s’ouvrir.
N’y saisir aucune donnée réelle.

## Hypothèses à confirmer (section 11 du document)

Voir `docs/plans/2026-11-25-trustpharma-mvp.md`. En résumé : prix de vente unique par produit, valorisation au coût
d’achat réel du lot, devise CDF et TVA 0 % par défaut (modifiables), numéro de lot fabricant conservé, ordonnance exigée
pour un client non agréé, stupéfiants réservés aux officines agréées, transfert du lot entier, factures marquées
« Document non fiscal ».

## Captures d’écran

Toutes dans [`docs/screenshots/`](docs/screenshots) : connexion, tableau de bord, produits, fiche produit, lots,
traçabilité d’un lot, mouvements, bon de commande, saisie de réception, nouvelle vente avec aperçu FEFO, vente et facture,
ventes, clients, fournisseurs, référentiels, utilisateurs, et deux vues mobiles.
