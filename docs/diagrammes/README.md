# Diagrammes TrustPharma

Établis à partir du code (routes, services, `server/src/sql/001_schema.sql`). Sources Mermaid : fichiers `.mmd` ; images : `.png` (et `.svg` pour les deux grands diagrammes). Page de consultation : `index.html`.

Régénérer une image : `npx -p @mermaid-js/mermaid-cli mmdc -i classes.mmd -o classes.png -b white -s 2`

## 1. Cas d’utilisation

### Vue d’ensemble

Chaque rôle hérite des cas communs ; l’administrateur passe tous les contrôles de rôle.

![Vue d’ensemble](cas-utilisation-ensemble.png)

```mermaid
flowchart LR
  U["«acteur»<br/><b>Utilisateur connecté</b>"]:::acteur
  ADM["«acteur»<br/><b>Administrateur</b><br/><i>+ tous les droits</i>"]:::acteur
  ACH["«acteur»<br/><b>Responsable achats</b>"]:::acteur
  MAG["«acteur»<br/><b>Magasinier</b>"]:::acteur
  VEN["«acteur»<br/><b>Vendeur</b>"]:::acteur
  RES["«acteur»<br/><b>Responsable</b>"]:::acteur
  VIS["«acteur»<br/><b>Visiteur</b>"]:::acteur
  CLI["«acteur»<br/><b>Client (boutique)</b>"]:::acteur
  subgraph SYS["Système TrustPharma"]
    direction TB
    P_COM[["Commun : connexion, tableau de bord,<br/>recherche, consultation du stock"]]
    P_ADM[["Administration"]]
    P_REF[["Référentiels et achats"]]
    P_STK[["Stock"]]
    P_VTE[["Ventes et encaissements"]]
    P_PIL[["Pilotage et contrôle"]]
    P_BTQ[["Boutique en ligne"]]
  end
  ADM & ACH & MAG & VEN & RES -.->|hérite de| U
  U --- P_COM
  ADM --- P_ADM
  ACH --- P_REF
  MAG --- P_STK
  VEN --- P_VTE
  RES --- P_PIL
  CLI -.->|hérite de| VIS
  VIS --- P_BTQ
  CLI --- P_BTQ
  P_BTQ -.->|«commande = vente EN_LIGNE»| P_VTE
  classDef acteur fill:#ffffff,stroke:#10223a,stroke-width:1.5px,color:#10223a
```

### Utilisateur connecté

Ouverts à tout compte actif, quel que soit son rôle.

![Utilisateur connecté](cas-utilisation-commun.png)

```mermaid
flowchart LR
  ACT_COMMUN["«acteur»<br/><b>Utilisateur connecté</b>"]:::acteur
  subgraph SYS_COMMUN["Commun"]
    direction TB
    C1(["S'authentifier"])
    C2(["Consulter le tableau de bord"])
    C3(["Rechercher par code (scan)"])
    C4(["Consulter stock, lots et mouvements"])
    C5(["Consulter la traçabilité d'un lot"])
    C6(["Imprimer une facture PDF"])
    C7(["Imprimer l'étiquette d'un lot"])
  end
  ACT_COMMUN --- C1
  ACT_COMMUN --- C2
  ACT_COMMUN --- C3
  ACT_COMMUN --- C4
  ACT_COMMUN --- C5
  ACT_COMMUN --- C6
  ACT_COMMUN --- C7
  classDef acteur fill:#ffffff,stroke:#10223a,stroke-width:1.5px,color:#10223a
```

### Administrateur

Comptes, paramètres et référentiels de structure. Un entrepôt qui contient du stock ne peut pas être désactivé.

![Administrateur](cas-utilisation-administrateur.png)

```mermaid
flowchart LR
  ACT_ADMINISTRATEUR["«acteur»<br/><b>Administrateur</b><br/><i>+ tous les autres cas</i>"]:::acteur
  subgraph SYS_ADMINISTRATEUR["Administration"]
    direction TB
    A1(["Gérer les utilisateurs"])
    A2(["Attribuer les rôles"])
    A3(["Gérer les paramètres<br/>(devise, TVA, alerte péremption)"])
    A4(["Gérer les catégories"])
    A5(["Gérer les formes galéniques"])
    A6(["Gérer les entrepôts"])
    A7(["Désactiver un entrepôt"])
    A8(["Vérifier qu'il est vide"])
  end
  ACT_ADMINISTRATEUR --- A2
  ACT_ADMINISTRATEUR --- A3
  ACT_ADMINISTRATEUR --- A4
  ACT_ADMINISTRATEUR --- A5
  ACT_ADMINISTRATEUR --- A6
  A2 -.->|«include»| A1
  A7 -.->|«extend»| A6
  A7 -.->|«include»| A8
  classDef acteur fill:#ffffff,stroke:#10223a,stroke-width:1.5px,color:#10223a
```

### Responsable achats

Le code produit est calculé par le serveur puis figé.

![Responsable achats](cas-utilisation-achats.png)

```mermaid
flowchart LR
  ACT_ACHATS["«acteur»<br/><b>Responsable achats</b>"]:::acteur
  subgraph SYS_ACHATS["Référentiels et achats"]
    direction TB
    R1(["Gérer les produits"])
    R2(["Générer le code<br/>CAT-MOLE-DOSE-FORME"])
    R3(["Gérer les laboratoires"])
    R4(["Gérer les fournisseurs"])
    R5(["Associer produit et fournisseur<br/>(prix de référence)"])
    R6(["Créer / modifier un bon de commande"])
    R7(["Valider un bon de commande"])
    R8(["Annuler un bon de commande"])
    R9(["Ajouter / changer l'image du produit"])
  end
  ACT_ACHATS --- R1
  ACT_ACHATS --- R3
  ACT_ACHATS --- R4
  ACT_ACHATS --- R5
  ACT_ACHATS --- R6
  ACT_ACHATS --- R7
  ACT_ACHATS --- R8
  R1 -.->|«include»| R2
  R9 -.->|«extend»| R1
  classDef acteur fill:#ffffff,stroke:#10223a,stroke-width:1.5px,color:#10223a
```

### Magasinier

Un produit 2–8 °C ne peut être rangé que dans un emplacement à température contrôlée.

![Magasinier](cas-utilisation-magasinier.png)

```mermaid
flowchart LR
  ACT_MAGASINIER["«acteur»<br/><b>Magasinier</b>"]:::acteur
  subgraph SYS_MAGASINIER["Stock"]
    direction TB
    M1(["Réceptionner une livraison"])
    M2(["Créer ou compléter un lot"])
    M3(["Refuser une quantité (motif)"])
    M4(["Mettre un lot en quarantaine"])
    M5(["Gérer les emplacements"])
    M6(["Changer le statut d'un lot"])
    M7(["Ajuster le stock"])
    M8(["Détruire un lot"])
    M9(["Transférer un lot"])
    M10(["Contrôler la chaîne du froid"])
  end
  ACT_MAGASINIER --- M1
  ACT_MAGASINIER --- M5
  ACT_MAGASINIER --- M6
  ACT_MAGASINIER --- M7
  ACT_MAGASINIER --- M8
  ACT_MAGASINIER --- M9
  M1 -.->|«include»| M2
  M3 -.->|«extend»| M1
  M4 -.->|«extend»| M1
  M1 -.->|«include»| M10
  M9 -.->|«include»| M10
  classDef acteur fill:#ffffff,stroke:#10223a,stroke-width:1.5px,color:#10223a
```

### Vendeur

La validation enchaîne les contrôles réglementaires, le prélèvement FEFO et l’émission de la facture, dans une seule transaction.

![Vendeur](cas-utilisation-vendeur.png)

```mermaid
flowchart LR
  ACT_VENDEUR["«acteur»<br/><b>Vendeur</b>"]:::acteur
  subgraph SYS_VENDEUR["Ventes et encaissements"]
    direction TB
    V1(["Gérer les clients B2B / B2C"])
    V2(["Créer / modifier une vente"])
    V3(["Voir l'aperçu FEFO"])
    V4(["Valider une vente"])
    V5(["Contrôler ordonnance / stupéfiants"])
    V6(["Prélever les lots en FEFO"])
    V7(["Émettre la facture"])
    V8(["Annuler une vente"])
    V9(["Enregistrer un paiement"])
    V10(["Paiement partiel"])
    V11(["Confirmer une commande en ligne"])
    V12(["Vérifier un paiement déclaré<br/>par le client"])
  end
  ACT_VENDEUR --- V1
  ACT_VENDEUR --- V2
  ACT_VENDEUR --- V4
  ACT_VENDEUR --- V8
  ACT_VENDEUR --- V9
  ACT_VENDEUR --- V11
  V3 -.->|«extend»| V2
  V4 -.->|«include»| V5
  V4 -.->|«include»| V6
  V4 -.->|«include»| V7
  V10 -.->|«extend»| V9
  V11 -.->|«include»| V4
  V12 -.->|«extend»| V9
  classDef acteur fill:#ffffff,stroke:#10223a,stroke-width:1.5px,color:#10223a
```

### Responsable

Rôle de contrôle : validations, rappels de lots et journal d’audit.

![Responsable](cas-utilisation-responsable.png)

```mermaid
flowchart LR
  ACT_RESPONSABLE["«acteur»<br/><b>Responsable</b>"]:::acteur
  subgraph SYS_RESPONSABLE["Pilotage et contrôle"]
    direction TB
    P1(["Valider / annuler un bon de commande"])
    P2(["Rappeler ou bloquer un lot"])
    P3(["Identifier les clients destinataires"])
    P4(["Annuler une vente"])
    P5(["Consulter le journal d'audit"])
    P6(["Suivre le tableau de bord"])
  end
  ACT_RESPONSABLE --- P1
  ACT_RESPONSABLE --- P2
  ACT_RESPONSABLE --- P4
  ACT_RESPONSABLE --- P5
  ACT_RESPONSABLE --- P6
  P3 -.->|«extend»| P2
  classDef acteur fill:#ffffff,stroke:#10223a,stroke-width:1.5px,color:#10223a
```

### Boutique en ligne

Visiteur et client de la boutique. Une commande devient une vente EN_LIGNE en brouillon que le vendeur confirme ; le paiement déclaré par le client est vérifié avant encaissement.

![Boutique en ligne](cas-utilisation-boutique.png)

```mermaid
flowchart LR
  ACT_VIS["«acteur»<br/><b>Visiteur</b>"]:::acteur
  ACT_CLI["«acteur»<br/><b>Client (boutique)</b><br/><i>particulier ou professionnel</i>"]:::acteur
  ACT_VEN["«acteur secondaire»<br/><b>Vendeur</b>"]:::acteur
  subgraph SYS_BOUTIQUE["Boutique en ligne"]
    direction TB
    B1(["Consulter le catalogue"])
    B2(["Rechercher un produit"])
    B3(["Gérer le panier"])
    B4(["Créer un compte"])
    B5(["Se connecter"])
    B6(["Passer une commande"])
    B7(["Vérifier stock et prix"])
    B8(["Saisir l'ordonnance"])
    B9(["Suivre ses commandes"])
    B10(["Télécharger la facture"])
    B11(["Annuler une commande<br/>non confirmée"])
    B12(["Déclarer un paiement<br/>Mobile Money / virement"])
    B13(["Gérer ses informations"])
  end
  ACT_CLI -.->|hérite de| ACT_VIS
  ACT_VIS --- B1
  ACT_VIS --- B2
  ACT_VIS --- B3
  ACT_VIS --- B4
  ACT_CLI --- B5
  ACT_CLI --- B6
  ACT_CLI --- B9
  ACT_CLI --- B11
  ACT_CLI --- B12
  ACT_CLI --- B13
  B6 -.->|«include»| B7
  B8 -.->|«extend»| B6
  B10 -.->|«extend»| B9
  B6 --- ACT_VEN
  B12 --- ACT_VEN
  classDef acteur fill:#ffffff,stroke:#10223a,stroke-width:1.5px,color:#10223a
```

### Version PlantUML (acteurs en bonhommes)

Sources `.puml` et images dans [`plantuml/`](plantuml/). Régénérer : `docker run --rm -e PLANTUML_LIMIT_SIZE=8192 -v "$PWD/plantuml:/data" -w /data plantuml/plantuml -charset UTF-8 -tpng "*.puml"`

![Vue d’ensemble](plantuml/cas-utilisation-ensemble.png)

![Diagramme global](plantuml/cas-utilisation-global.png)

![Utilisateur connecté](plantuml/cas-utilisation-commun.png)

![Administrateur](plantuml/cas-utilisation-administrateur.png)

![Responsable achats](plantuml/cas-utilisation-achats.png)

![Magasinier](plantuml/cas-utilisation-magasinier.png)

![Vendeur](plantuml/cas-utilisation-vendeur.png)

![Responsable](plantuml/cas-utilisation-responsable.png)

![Boutique en ligne](plantuml/cas-utilisation-boutique.png)

## 2. Diagramme de classes

`Vente` correspond à la table `commande`. Les codes métier sont figés et les mouvements de stock sont immuables (triggers PostgreSQL).

![Diagramme de classes](classes.png)

```mermaid
classDiagram
  direction LR

  class Utilisateur {
    +String login
    +String nom
    +String prenom
    +String email
    +Boolean actif
    +connecter(motDePasse)
    +peut(roles) Boolean
  }
  class Role {
    +String libelle
    +String description
  }
  class Parametre {
    +String devise
    +Decimal taux_tva
    +int jours_alerte_peremption
  }
  class JournalAudit {
    +DateTime date_action
    +String action
    +String entite
    +Json details
  }

  class Categorie {
    +String code_categorie «3 lettres»
    +String libelle
    +Boolean actif
  }
  class FormePharmaceutique {
    +String code_forme «2 lettres»
    +String libelle
  }
  class Laboratoire {
    +String nom
    +String pays
  }
  class Produit {
    +String code_produit «figé»
    +String code_gtin
    +String designation
    +String dci
    +int dosage_mg
    +Boolean sur_ordonnance
    +Decimal temperature_min
    +Decimal temperature_max
    +int seuil_min
    +Decimal prix_vente
    +DateTime image_maj
    +creer() Produit
    +modifier(champs)
    +stockUtilisable() int
    +changerImage(fichier)
    +retirerImage()
  }
  class ProduitImage {
    +String type_mime «jpeg, png, webp»
    +Binary contenu
    +int taille «≤ 2 Mo»
    +DateTime date_maj
  }
  class Fournisseur {
    +String code_fournisseur «FOU-NOM-NN»
    +String raison_sociale
    +String contact
    +int delai_livraison_jours
    +creer() Fournisseur
  }
  class ProduitFournisseur {
    +Decimal prix_achat_reference
    +String reference_fournisseur
    +int delai_livraison_jours
  }
  class Client {
    +String code_client «CLI-B2B/B2C-NNNN»
    +TypeClient type_client
    +String nom
    +String raison_sociale
    +String numero_agrement
    +Boolean compte_actif
    +String mot_de_passe_hash «compte boutique»
    +DateTime date_derniere_connexion
    +creer() Client
    +inscrire(email, motDePasse)
    +connecter(email, motDePasse)
    +changerMotDePasse()
  }

  class BonCommande {
    +String reference_bc «ACH-AAAA-NNNN»
    +Date date_livraison_prevue
    +StatutBonCommande statut
    +Decimal montant_total
    +creer()
    +modifier()
    +valider()
    +annuler(motif)
  }
  class LigneBonCommande {
    +int quantite_commandee
    +Decimal prix_achat
    +Decimal remise
    +Decimal montant_ligne
    +quantiteRestante() int
  }
  class Reception {
    +String reference_reception
    +String numero_bl
    +DateTime date_reception
    +creer(lignes)
  }
  class LigneReception {
    +int quantite_recue
    +int quantite_refusee
    +String motif_refus
  }

  class Entrepot {
    +String code_entrepot
    +String nom
    +String adresse
    +Boolean actif
  }
  class Emplacement {
    +String code_emplacement
    +String zone
    +Boolean temperature_controlee
    +Boolean actif
  }
  class Lot {
    +String numero_lot «LOT-AAMM-NNN»
    +String numero_lot_fabricant
    +Date date_peremption
    +int quantite_initiale
    +int quantite_disponible
    +int quantite_reservee
    +Decimal prix_achat_unitaire
    +StatutLot statut
    +changerStatut(statut, motif)
    +ajuster(quantite, motif)
    +detruire(quantite, motif)
    +transferer(emplacement)
    +tracabilite()
  }
  class MouvementStock {
    +String reference_mouvement
    +TypeMouvement type_mouvement
    +int sens «-1, 0, +1»
    +int quantite
    +DateTime date_mouvement
    +String motif
  }

  class Vente {
    +String reference_commande «VEN-AAAA-NNNNN»
    +Canal canal
    +StatutVente statut
    +Decimal montant_total
    +String reference_ordonnance
    +String prescripteur
    +String adresse_livraison
    +String telephone_livraison
    +ModePaiementPrevu mode_paiement_prevu
    +String reference_paiement_client
    +creer()
    +modifier()
    +apercuFefo()
    +controlesReglementaires()
    +valider() Facture
    +annuler(motif)
    +passerEnLigne(panier) «boutique»
    +declarerPaiement(mode, reference) «boutique»
  }
  class LigneVente {
    +int quantite
    +Decimal prix_unitaire
    +Decimal remise
    +Decimal montant_ligne
  }
  class AffectationLot {
    +int quantite
    +DateTime date_affectation
  }
  class Facture {
    +String numero_facture «FAC-AAAA-NNNNN»
    +Decimal montant_ht
    +Decimal taux_tva
    +Decimal montant_ttc
    +StatutFacture statut
    +resteAPayer() Decimal
  }
  class Paiement {
    +String reference_paiement «PAY-AAAA-NNNNN»
    +Decimal montant
    +ModePaiement mode
    +String reference_externe
    +enregistrer()
  }

  class StatutBonCommande {
    <<enumeration>>
    BROUILLON
    VALIDÉ
    PARTIELLEMENT_REÇU
    REÇU
    ANNULÉ
  }
  class StatutLot {
    <<enumeration>>
    DISPONIBLE
    QUARANTAINE
    BLOQUÉ
    RAPPELÉ
    PÉRIMÉ
    ÉPUISÉ
  }
  class StatutVente {
    <<enumeration>>
    BROUILLON
    VALIDÉE
    PARTIELLEMENT_PAYÉE
    PAYÉE
    ANNULÉE
  }
  class TypeMouvement {
    <<enumeration>>
    ENTRÉE
    SORTIE
    AJUSTEMENT
    RETOUR
    DESTRUCTION
    TRANSFERT
  }
  class Canal {
    <<enumeration>>
    MAGASIN
    TELEPHONE
    EMAIL
    LIVRAISON
    EN_LIGNE
  }
  class ModePaiementPrevu {
    <<enumeration>>
    À_LA_LIVRAISON
    MOBILE_MONEY
    VIREMENT
  }
  class ModePaiement {
    <<enumeration>>
    ESPÈCES
    MOBILE_MONEY
    VIREMENT
    CARTE
    AUTRE
  }

  Utilisateur "0..*" -- "1..*" Role : possède
  Utilisateur "0..1" --> "0..*" JournalAudit : trace

  Categorie "1" <-- "0..*" Produit : classé dans
  FormePharmaceutique "1" <-- "0..*" Produit : forme
  Laboratoire "0..1" <-- "0..*" Produit : fabriqué par
  Produit "1" -- "0..*" ProduitFournisseur : est proposé
  Fournisseur "1" -- "0..*" ProduitFournisseur : propose
  Produit "1" *-- "0..1" ProduitImage : illustré par

  Fournisseur "1" <-- "0..*" BonCommande : adressé à
  Utilisateur "1" <-- "0..*" BonCommande : créé / validé par
  BonCommande "1" *-- "1..*" LigneBonCommande
  LigneBonCommande "0..*" --> "1" Produit
  BonCommande "1" <-- "0..*" Reception : reçoit
  Reception "1" *-- "1..*" LigneReception
  LigneReception "0..*" --> "1" LigneBonCommande
  LigneReception "0..*" --> "1" Lot : alimente

  Entrepot "1" *-- "0..*" Emplacement
  Lot "0..*" --> "0..1" Emplacement : rangé dans
  Lot "0..*" --> "1" Produit
  Lot "1" <-- "0..*" MouvementStock : concerne
  MouvementStock "0..*" --> "1" Utilisateur : signé par

  Client "0..1" <-- "0..*" Vente : achète
  Utilisateur "1" <-- "0..*" Vente : vendeur
  Vente "1" *-- "1..*" LigneVente
  LigneVente "0..*" --> "1" Produit
  LigneVente "1" *-- "1..*" AffectationLot : prélèvement FEFO
  AffectationLot "0..*" --> "1" Lot
  Vente "1" -- "0..1" Facture : génère
  Facture "1" *-- "0..*" Paiement

  BonCommande ..> StatutBonCommande
  Lot ..> StatutLot
  Vente ..> StatutVente
  MouvementStock ..> TypeMouvement
  Paiement ..> ModePaiement
  Vente ..> Canal
  Vente ..> ModePaiementPrevu
```

## 3. Schéma de la base de données

PostgreSQL 16, 27 tables. Vues : `v_lot`, `v_stock_produit`.

![Schéma de la base de données](base-de-donnees.png)

```mermaid
erDiagram
  utilisateur {
    bigint id_utilisateur PK
    varchar login UK
    varchar mot_de_passe_hash
    varchar nom
    varchar prenom
    varchar email UK
    varchar telephone
    boolean actif
    timestamptz date_creation
  }
  role {
    bigint id_role PK
    varchar libelle UK
    varchar description
  }
  utilisateur_role {
    bigint id_utilisateur PK, FK
    bigint id_role PK, FK
  }
  parametre {
    varchar cle PK
    varchar valeur
  }
  compteur {
    varchar cle PK
    int valeur
  }
  journal_audit {
    bigint id_journal PK
    timestamptz date_action
    bigint id_utilisateur FK
    varchar action
    varchar entite
    bigint id_entite
    jsonb details
  }
  categorie {
    bigint id_categorie PK
    varchar code_categorie UK "3 lettres"
    varchar libelle UK
    text description
    boolean actif
  }
  forme_pharmaceutique {
    bigint id_forme PK
    varchar code_forme UK "2 lettres"
    varchar libelle UK
  }
  laboratoire {
    bigint id_laboratoire PK
    varchar nom
    varchar pays
    boolean actif
  }
  produit {
    bigint id_produit PK
    varchar code_produit UK "figé par trigger"
    varchar code_gtin UK
    varchar designation
    varchar dci
    varchar segment_mole
    int dosage_mg
    varchar segment_dose
    bigint id_categorie FK
    bigint id_forme FK
    bigint id_laboratoire FK
    varchar numero_amm
    varchar classe_reglementaire
    boolean sur_ordonnance
    numeric temperature_min
    numeric temperature_max
    int seuil_min
    int seuil_reappro
    int stock_securite
    numeric prix_vente
    boolean actif
    timestamptz date_creation
    timestamptz image_maj "version de l'image"
  }
  produit_image {
    bigint id_produit PK, FK
    varchar type_mime "jpeg, png, webp"
    bytea contenu
    int taille "2 Mo max"
    timestamptz date_maj
  }
  fournisseur {
    bigint id_fournisseur PK
    varchar code_fournisseur UK "FOU-NOM-NN"
    varchar raison_sociale
    varchar contact
    varchar email
    varchar telephone
    text adresse
    int delai_livraison_jours
    boolean actif
    timestamptz date_creation
  }
  produit_fournisseur {
    bigint id_produit PK, FK
    bigint id_fournisseur PK, FK
    numeric prix_achat_reference
    varchar reference_fournisseur
    int delai_livraison_jours
  }
  client {
    bigint id_client PK
    varchar code_client UK "CLI-B2B/B2C-NNNN"
    varchar type_client "B2B ou B2C"
    varchar nom
    varchar prenom
    varchar raison_sociale
    varchar email
    varchar telephone
    text adresse
    varchar numero_agrement
    boolean compte_actif
    timestamptz date_inscription
    varchar mot_de_passe_hash "compte boutique"
    timestamptz date_derniere_connexion
  }
  bon_commande {
    bigint id_bc PK
    varchar reference_bc UK "ACH-AAAA-NNNN"
    timestamptz date_bc
    date date_livraison_prevue
    varchar statut
    numeric montant_total
    bigint id_fournisseur FK
    bigint id_createur FK
    bigint id_validateur FK
    timestamptz date_validation
  }
  ligne_bon_commande {
    bigint id_ligne_bc PK
    bigint id_bc FK
    bigint id_produit FK
    int quantite_commandee
    numeric prix_achat
    numeric remise
    numeric montant_ligne
  }
  entrepot {
    bigint id_entrepot PK
    varchar code_entrepot UK
    varchar nom
    text adresse
    boolean actif
  }
  emplacement {
    bigint id_emplacement PK
    bigint id_entrepot FK "UK avec code"
    varchar code_emplacement
    varchar zone
    boolean temperature_controlee
    boolean actif
  }
  lot {
    bigint id_lot PK
    varchar numero_lot UK "LOT-AAMM-NNN"
    varchar numero_lot_fabricant
    bigint id_produit FK
    date date_fabrication
    date date_peremption
    int quantite_initiale
    int quantite_disponible
    int quantite_reservee
    numeric prix_achat_unitaire
    varchar statut
    bigint id_emplacement FK
    timestamptz date_creation
  }
  reception {
    bigint id_reception PK
    varchar reference_reception UK
    timestamptz date_reception
    varchar numero_bl
    varchar statut
    bigint id_bc FK
    bigint id_utilisateur FK
  }
  ligne_reception {
    bigint id_ligne_rec PK
    bigint id_reception FK
    bigint id_ligne_bc FK
    bigint id_lot FK
    int quantite_recue
    int quantite_refusee
    text motif_refus
  }
  commande {
    bigint id_commande PK
    varchar reference_commande UK "VEN-AAAA-NNNNN"
    timestamptz date_commande
    varchar canal "dont EN_LIGNE"
    varchar statut
    numeric montant_total
    numeric remise_totale
    varchar reference_ordonnance
    varchar prescripteur
    bigint id_client FK
    bigint id_vendeur FK
    timestamptz date_validation
    text adresse_livraison
    varchar telephone_livraison
    text note_client
    varchar mode_paiement_prevu
    varchar reference_paiement_client
    timestamptz date_declaration_paiement
  }
  ligne_commande {
    bigint id_ligne PK
    bigint id_commande FK
    bigint id_produit FK
    int quantite
    numeric prix_unitaire
    numeric remise
    numeric montant_ligne
  }
  affectation_lot {
    bigint id_affectation PK
    bigint id_ligne FK
    bigint id_lot FK
    int quantite
    timestamptz date_affectation
  }
  mouvement_stock {
    bigint id_mouvement PK
    varchar reference_mouvement UK
    varchar type_mouvement
    smallint sens "-1, 0 ou +1"
    int quantite
    timestamptz date_mouvement
    text motif
    bigint id_lot FK
    bigint id_utilisateur FK
    bigint id_reception FK
    bigint id_commande FK
    bigint id_emplacement_source FK
    bigint id_emplacement_dest FK
  }
  facture {
    bigint id_facture PK
    varchar numero_facture UK "FAC-AAAA-NNNNN"
    timestamptz date_facture
    numeric montant_ht
    numeric taux_tva
    numeric montant_ttc
    varchar statut
    bigint id_commande FK, UK
  }
  paiement {
    bigint id_paiement PK
    varchar reference_paiement UK "PAY-AAAA-NNNNN"
    numeric montant
    varchar mode
    varchar reference_externe
    timestamptz date_paiement
    varchar statut
    bigint id_facture FK
    bigint id_utilisateur FK
  }

  utilisateur ||--o{ utilisateur_role : "a"
  role ||--o{ utilisateur_role : "attribué"
  utilisateur |o--o{ journal_audit : "auteur"

  categorie ||--o{ produit : "classe"
  forme_pharmaceutique ||--o{ produit : "forme"
  laboratoire |o--o{ produit : "fabrique"
  produit ||--o| produit_image : "illustré par"
  produit ||--o{ produit_fournisseur : "proposé"
  fournisseur ||--o{ produit_fournisseur : "propose"

  fournisseur ||--o{ bon_commande : "reçoit"
  utilisateur ||--o{ bon_commande : "crée / valide"
  bon_commande ||--|{ ligne_bon_commande : "contient"
  produit ||--o{ ligne_bon_commande : "commandé"
  bon_commande ||--o{ reception : "livré par"
  utilisateur ||--o{ reception : "saisit"
  reception ||--|{ ligne_reception : "contient"
  ligne_bon_commande ||--o{ ligne_reception : "reçue en"
  lot ||--o{ ligne_reception : "créé / complété par"

  entrepot ||--o{ emplacement : "contient"
  emplacement |o--o{ lot : "range"
  produit ||--o{ lot : "décliné en"

  client |o--o{ commande : "passe"
  utilisateur ||--o{ commande : "vend"
  commande ||--|{ ligne_commande : "contient"
  produit ||--o{ ligne_commande : "vendu"
  ligne_commande ||--o{ affectation_lot : "prélevée sur"
  lot ||--o{ affectation_lot : "prélevé"

  lot ||--o{ mouvement_stock : "historique"
  utilisateur ||--o{ mouvement_stock : "signe"
  reception |o--o{ mouvement_stock : "entrée"
  commande |o--o{ mouvement_stock : "sortie / retour"
  emplacement |o--o{ mouvement_stock : "source / destination"

  commande ||--o| facture : "facturée"
  facture ||--o{ paiement : "réglée par"
  utilisateur ||--o{ paiement : "encaisse"
```
