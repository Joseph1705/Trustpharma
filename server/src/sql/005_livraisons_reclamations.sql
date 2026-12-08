-- Suivi des livraisons, réclamations et retours (énoncé, partie III-A).

-- ============ Livraison d'une vente ============
-- Une livraison par vente au plus. Le code de confirmation est remis au client (boutique) ;
-- le livreur le saisit à la remise du colis : c'est la preuve de livraison.
CREATE TABLE livraison (
  id_livraison      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference         VARCHAR(20) NOT NULL UNIQUE CHECK (reference ~ '^LIV-[0-9]{4}-[0-9]{5,}$'),
  id_commande       BIGINT NOT NULL UNIQUE REFERENCES commande(id_commande),
  statut            VARCHAR(20) NOT NULL DEFAULT 'EN_PRÉPARATION'
                    CHECK (statut IN ('EN_PRÉPARATION','EXPÉDIÉE','LIVRÉE','ÉCHEC')),
  adresse           TEXT NOT NULL,
  telephone         VARCHAR(30),
  livreur           VARCHAR(100),
  code_confirmation CHAR(6) NOT NULL CHECK (code_confirmation ~ '^[0-9]{6}$'),
  receptionnaire    VARCHAR(100),
  date_creation     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  date_expedition   TIMESTAMPTZ,
  date_livraison    TIMESTAMPTZ,
  CHECK (statut <> 'LIVRÉE' OR (date_livraison IS NOT NULL AND receptionnaire IS NOT NULL))
);

-- Historique visible par le client : chaque changement de statut.
CREATE TABLE livraison_evenement (
  id_evenement   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_livraison   BIGINT NOT NULL REFERENCES livraison(id_livraison),
  statut         VARCHAR(20) NOT NULL,
  commentaire    TEXT,
  date_evenement TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  id_utilisateur BIGINT NOT NULL REFERENCES utilisateur(id_utilisateur)
);
CREATE INDEX livraison_evenement_idx ON livraison_evenement(id_livraison, date_evenement);

-- ============ Réclamations et retours ============
-- Trois motifs seulement (sécurité sanitaire) : erreur de préparation, produit endommagé, rappel de lot.
-- Un retour accepté donne un avoir ; les unités reprises vont en quarantaine et ne reviennent jamais en vente.
CREATE TABLE reclamation (
  id_reclamation   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference        VARCHAR(20) NOT NULL UNIQUE CHECK (reference ~ '^RCL-[0-9]{4}-[0-9]{4,}$'),
  id_commande      BIGINT NOT NULL REFERENCES commande(id_commande),
  id_client        BIGINT NOT NULL REFERENCES client(id_client),
  motif            VARCHAR(30) NOT NULL CHECK (motif IN ('ERREUR_PRÉPARATION','PRODUIT_ENDOMMAGÉ','RAPPEL_LOT')),
  description      TEXT NOT NULL,
  statut           VARCHAR(20) NOT NULL DEFAULT 'OUVERTE' CHECK (statut IN ('OUVERTE','ACCEPTÉE','REFUSÉE')),
  reponse          TEXT,
  reference_avoir  VARCHAR(20) UNIQUE,
  montant_avoir    NUMERIC(12,2) CHECK (montant_avoir >= 0),
  date_creation    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  date_traitement  TIMESTAMPTZ,
  id_traite_par    BIGINT REFERENCES utilisateur(id_utilisateur),
  CHECK (statut = 'OUVERTE' OR (date_traitement IS NOT NULL AND id_traite_par IS NOT NULL AND reponse IS NOT NULL)),
  CHECK (statut <> 'ACCEPTÉE' OR (reference_avoir IS NOT NULL AND montant_avoir IS NOT NULL))
);
CREATE INDEX reclamation_client_idx ON reclamation(id_client, date_creation DESC);

CREATE TABLE ligne_reclamation (
  id_ligne_reclamation BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_reclamation       BIGINT NOT NULL REFERENCES reclamation(id_reclamation),
  id_ligne             BIGINT NOT NULL REFERENCES ligne_commande(id_ligne),
  quantite             INTEGER NOT NULL CHECK (quantite > 0),
  UNIQUE (id_reclamation, id_ligne)
);
