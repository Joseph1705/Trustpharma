-- Images produit et boutique en ligne (e-commerce relié à la gestion).

-- ============ Image du produit ============
-- Stockée en base : elle suit les sauvegardes pg_dump et ne demande aucun volume Docker.
CREATE TABLE produit_image (
  id_produit BIGINT PRIMARY KEY REFERENCES produit(id_produit),
  type_mime  VARCHAR(20) NOT NULL CHECK (type_mime IN ('image/jpeg','image/png','image/webp')),
  contenu    BYTEA NOT NULL,
  taille     INTEGER NOT NULL CHECK (taille > 0 AND taille <= 2097152),
  date_maj   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Date de la dernière image : sert de version de cache (NULL = pas d'image).
ALTER TABLE produit ADD COLUMN image_maj TIMESTAMPTZ;

-- ============ Comptes clients de la boutique ============
ALTER TABLE client ADD COLUMN mot_de_passe_hash VARCHAR(255);
ALTER TABLE client ADD COLUMN date_derniere_connexion TIMESTAMPTZ;
-- Un e-mail ne sert qu'à un seul compte boutique.
CREATE UNIQUE INDEX client_email_compte_uq ON client (lower(email)) WHERE mot_de_passe_hash IS NOT NULL;

-- ============ Commandes en ligne ============
ALTER TABLE commande DROP CONSTRAINT commande_canal_check;
ALTER TABLE commande ADD CONSTRAINT commande_canal_check
  CHECK (canal IN ('MAGASIN','TELEPHONE','EMAIL','LIVRAISON','EN_LIGNE'));
ALTER TABLE commande ADD COLUMN adresse_livraison TEXT;
ALTER TABLE commande ADD COLUMN telephone_livraison VARCHAR(30);
ALTER TABLE commande ADD COLUMN note_client TEXT;
-- Mode choisi par le client ; le paiement réel reste enregistré dans `paiement` par un vendeur.
ALTER TABLE commande ADD COLUMN mode_paiement_prevu VARCHAR(30)
  CHECK (mode_paiement_prevu IN ('À_LA_LIVRAISON','MOBILE_MONEY','VIREMENT'));
ALTER TABLE commande ADD COLUMN reference_paiement_client VARCHAR(100);
ALTER TABLE commande ADD COLUMN date_declaration_paiement TIMESTAMPTZ;
CREATE INDEX commande_client_idx ON commande (id_client, date_commande DESC);

-- Compte technique qui signe les commandes passées en ligne (id_vendeur est obligatoire).
-- Désactivé et sans mot de passe utilisable : personne ne peut s'y connecter.
INSERT INTO utilisateur (login, mot_de_passe_hash, nom, actif)
VALUES ('boutique-en-ligne', '!', 'Boutique en ligne', FALSE);
