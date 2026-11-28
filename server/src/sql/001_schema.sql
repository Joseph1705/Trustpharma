-- TrustPharma MVP — schéma PostgreSQL (document de conception v1.0, section 5)
-- Les extensions au document sont signalées par « EXT ».

-- ============ Compteurs de références (génération atomique) ============
CREATE TABLE compteur (
  cle    VARCHAR(40) PRIMARY KEY,
  valeur INTEGER NOT NULL
);

-- EXT : paramètres modifiables (devise, TVA) — section 11 « à confirmer »
CREATE TABLE parametre (
  cle    VARCHAR(50) PRIMARY KEY,
  valeur VARCHAR(255) NOT NULL
);
INSERT INTO parametre (cle, valeur) VALUES ('devise', 'CDF'), ('taux_tva', '0'), ('jours_alerte_peremption', '90');

-- ============ 5.1 Administration ============
CREATE TABLE utilisateur (
  id_utilisateur    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  login             VARCHAR(50)  NOT NULL UNIQUE,
  mot_de_passe_hash VARCHAR(255) NOT NULL,
  nom               VARCHAR(100) NOT NULL,
  prenom            VARCHAR(100),
  email             VARCHAR(150) UNIQUE,
  telephone         VARCHAR(30),
  actif             BOOLEAN NOT NULL DEFAULT TRUE,
  date_creation     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE role (
  id_role     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  libelle     VARCHAR(50) NOT NULL UNIQUE,
  description VARCHAR(255)
);

CREATE TABLE utilisateur_role (
  id_utilisateur BIGINT NOT NULL REFERENCES utilisateur(id_utilisateur),
  id_role        BIGINT NOT NULL REFERENCES role(id_role),
  PRIMARY KEY (id_utilisateur, id_role)
);

INSERT INTO role (libelle, description) VALUES
  ('ADMINISTRATEUR', 'Administrateur : utilisateurs, référentiels, paramètres'),
  ('RESPONSABLE_ACHATS', 'Responsable achats : fournisseurs et bons de commande'),
  ('MAGASINIER', 'Magasinier : réceptions, lots, mouvements de stock'),
  ('VENDEUR', 'Vendeur : clients, ventes, paiements'),
  ('RESPONSABLE', 'Responsable : consultation et pilotage');

-- ============ 5.2 Référentiels ============
CREATE TABLE categorie (
  id_categorie   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code_categorie VARCHAR(3)   NOT NULL UNIQUE CHECK (code_categorie ~ '^[A-Z]{3}$'),
  libelle        VARCHAR(100) NOT NULL UNIQUE,
  description    TEXT,
  actif          BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE laboratoire (
  id_laboratoire BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nom            VARCHAR(150) NOT NULL,
  pays           VARCHAR(100),
  actif          BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE forme_pharmaceutique (
  id_forme   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code_forme VARCHAR(2)  NOT NULL UNIQUE CHECK (code_forme ~ '^[A-Z]{2}$'),
  libelle    VARCHAR(50) NOT NULL UNIQUE
);

INSERT INTO categorie (code_categorie, libelle) VALUES
  ('ANL','Antalgique'),('ATB','Antibiotique'),('AIN','Anti-inflammatoire'),('PAL','Antipaludique'),
  ('DIA','Antidiabétique'),('GAS','Gastro-entérologie'),('PNE','Pneumologie'),('PED','Pédiatrie'),
  ('DER','Dermatologie'),('OPH','Ophtalmologie'),('VIT','Vitamine'),('URG','Urgence');

INSERT INTO forme_pharmaceutique (code_forme, libelle) VALUES
  ('CP','Comprimé'),('GE','Gélule'),('SI','Sirop'),('IN','Injectable'),('SP','Spray'),('CR','Crème'),('GT','Gouttes');

CREATE TABLE produit (
  id_produit           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code_produit         VARCHAR(50)  NOT NULL UNIQUE CHECK (code_produit ~ '^[A-Z]{3}-[A-Z0-9]{4}-[0-9]{4}-[A-Z]{2}(-[0-9]+)?$'),
  code_gtin            VARCHAR(30),
  designation          VARCHAR(150) NOT NULL,
  dci                  VARCHAR(150),
  segment_mole         VARCHAR(4)   NOT NULL,
  dosage_mg            INTEGER CHECK (dosage_mg >= 0),
  segment_dose         VARCHAR(4)   NOT NULL,
  id_categorie         BIGINT NOT NULL REFERENCES categorie(id_categorie),
  id_forme             BIGINT NOT NULL REFERENCES forme_pharmaceutique(id_forme),
  id_laboratoire       BIGINT REFERENCES laboratoire(id_laboratoire),
  numero_amm           VARCHAR(100),
  classe_reglementaire VARCHAR(30),
  sur_ordonnance       BOOLEAN NOT NULL DEFAULT FALSE,
  temperature_min      NUMERIC(5,2),
  temperature_max      NUMERIC(5,2),
  seuil_min            INTEGER NOT NULL DEFAULT 0 CHECK (seuil_min >= 0),
  seuil_reappro        INTEGER CHECK (seuil_reappro >= 0),
  stock_securite       INTEGER CHECK (stock_securite >= 0),
  prix_vente           NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (prix_vente >= 0), -- EXT
  actif                BOOLEAN NOT NULL DEFAULT TRUE,
  date_creation        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (temperature_min IS NULL OR temperature_max IS NULL OR temperature_min <= temperature_max)
);
CREATE UNIQUE INDEX produit_gtin_uq ON produit(code_gtin) WHERE code_gtin IS NOT NULL;

-- ============ 5.3 Fournisseurs ============
CREATE TABLE fournisseur (
  id_fournisseur        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code_fournisseur      VARCHAR(20)  NOT NULL UNIQUE CHECK (code_fournisseur ~ '^FOU-[A-Z]{4}-[0-9]{2,}$'),
  raison_sociale        VARCHAR(150) NOT NULL,
  contact               VARCHAR(100),
  email                 VARCHAR(150),
  telephone             VARCHAR(30),
  adresse               TEXT,
  delai_livraison_jours INTEGER CHECK (delai_livraison_jours >= 0),
  actif                 BOOLEAN NOT NULL DEFAULT TRUE,
  date_creation         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE produit_fournisseur (
  id_produit            BIGINT NOT NULL REFERENCES produit(id_produit),
  id_fournisseur        BIGINT NOT NULL REFERENCES fournisseur(id_fournisseur),
  prix_achat_reference  NUMERIC(12,2) CHECK (prix_achat_reference >= 0),
  reference_fournisseur VARCHAR(100),
  delai_livraison_jours INTEGER CHECK (delai_livraison_jours >= 0),
  PRIMARY KEY (id_produit, id_fournisseur)
);

-- ============ 5.4 Clients ============
CREATE TABLE client (
  id_client        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code_client      VARCHAR(20) NOT NULL UNIQUE CHECK (code_client ~ '^CLI-(B2B|B2C)-[0-9]{4,}$'),
  type_client      VARCHAR(3)  NOT NULL CHECK (type_client IN ('B2B','B2C')),
  nom              VARCHAR(100),
  prenom           VARCHAR(100),
  raison_sociale   VARCHAR(150),
  email            VARCHAR(150),
  telephone        VARCHAR(30),
  adresse          TEXT,
  numero_agrement  VARCHAR(100),
  compte_actif     BOOLEAN NOT NULL DEFAULT TRUE,
  date_inscription TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (substring(code_client from 5 for 3) = type_client),
  CHECK (nom IS NOT NULL OR raison_sociale IS NOT NULL)
);

-- ============ 5.5 Achats ============
CREATE TABLE bon_commande (
  id_bc                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference_bc          VARCHAR(20) NOT NULL UNIQUE CHECK (reference_bc ~ '^ACH-[0-9]{4}-[0-9]{4,}$'),
  date_bc               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  date_livraison_prevue DATE,
  statut                VARCHAR(30) NOT NULL DEFAULT 'BROUILLON'
                        CHECK (statut IN ('BROUILLON','VALIDÉ','PARTIELLEMENT_REÇU','REÇU','ANNULÉ')),
  montant_total         NUMERIC(12,2) NOT NULL DEFAULT 0,
  id_fournisseur        BIGINT NOT NULL REFERENCES fournisseur(id_fournisseur),
  id_createur           BIGINT NOT NULL REFERENCES utilisateur(id_utilisateur),
  id_validateur         BIGINT REFERENCES utilisateur(id_utilisateur),
  date_validation       TIMESTAMPTZ
);

CREATE TABLE ligne_bon_commande (
  id_ligne_bc        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_bc              BIGINT NOT NULL REFERENCES bon_commande(id_bc),
  id_produit         BIGINT NOT NULL REFERENCES produit(id_produit),
  quantite_commandee INTEGER NOT NULL CHECK (quantite_commandee > 0),
  prix_achat         NUMERIC(12,2) NOT NULL CHECK (prix_achat >= 0),
  remise             NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (remise >= 0),
  montant_ligne      NUMERIC(12,2) NOT NULL CHECK (montant_ligne >= 0)
);

-- ============ 5.7 Entrepôts et emplacements ============
CREATE TABLE entrepot (
  id_entrepot   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code_entrepot VARCHAR(50)  NOT NULL UNIQUE,
  nom           VARCHAR(100) NOT NULL,
  adresse       TEXT,
  actif         BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE emplacement (
  id_emplacement        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_entrepot           BIGINT NOT NULL REFERENCES entrepot(id_entrepot),
  code_emplacement      VARCHAR(50) NOT NULL,
  zone                  VARCHAR(50),
  temperature_controlee BOOLEAN NOT NULL DEFAULT FALSE,
  actif                 BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (id_entrepot, code_emplacement)
);

-- ============ 5.8 Lots ============
CREATE TABLE lot (
  id_lot               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  numero_lot           VARCHAR(20) NOT NULL UNIQUE CHECK (numero_lot ~ '^LOT-[0-9]{4}-[0-9]{3,}$'),
  numero_lot_fabricant VARCHAR(50), -- EXT (section 11)
  id_produit           BIGINT NOT NULL REFERENCES produit(id_produit),
  date_fabrication     DATE,
  date_peremption      DATE NOT NULL,
  quantite_initiale    INTEGER NOT NULL CHECK (quantite_initiale >= 0),
  quantite_disponible  INTEGER NOT NULL DEFAULT 0 CHECK (quantite_disponible >= 0),
  quantite_reservee    INTEGER NOT NULL DEFAULT 0 CHECK (quantite_reservee >= 0),
  prix_achat_unitaire  NUMERIC(12,2) NOT NULL DEFAULT 0, -- EXT : valorisation au coût réel du lot
  statut               VARCHAR(30) NOT NULL DEFAULT 'DISPONIBLE'
                       CHECK (statut IN ('DISPONIBLE','QUARANTAINE','BLOQUÉ','RAPPELÉ','PÉRIMÉ','ÉPUISÉ')),
  id_emplacement       BIGINT REFERENCES emplacement(id_emplacement),
  date_creation        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (quantite_reservee <= quantite_disponible),
  CHECK (date_fabrication IS NULL OR date_fabrication < date_peremption)
);
CREATE INDEX lot_fefo_idx ON lot(id_produit, date_peremption, id_lot);

-- ============ 5.6 Réception ============
CREATE TABLE reception (
  id_reception        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference_reception VARCHAR(30) NOT NULL UNIQUE,
  date_reception      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  numero_bl           VARCHAR(100),
  statut              VARCHAR(30) NOT NULL DEFAULT 'VALIDÉE' CHECK (statut IN ('VALIDÉE','ANNULÉE')),
  id_bc               BIGINT NOT NULL REFERENCES bon_commande(id_bc),
  id_utilisateur      BIGINT NOT NULL REFERENCES utilisateur(id_utilisateur)
);

CREATE TABLE ligne_reception (
  id_ligne_rec     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_reception     BIGINT NOT NULL REFERENCES reception(id_reception),
  id_ligne_bc      BIGINT NOT NULL REFERENCES ligne_bon_commande(id_ligne_bc),
  id_lot           BIGINT NOT NULL REFERENCES lot(id_lot),
  quantite_recue   INTEGER NOT NULL CHECK (quantite_recue >= 0),
  quantite_refusee INTEGER NOT NULL DEFAULT 0 CHECK (quantite_refusee >= 0),
  motif_refus      TEXT -- EXT
);

-- ============ 5.9 Ventes ============
CREATE TABLE commande (
  id_commande          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference_commande   VARCHAR(20) NOT NULL UNIQUE CHECK (reference_commande ~ '^VEN-[0-9]{4}-[0-9]{5,}$'),
  date_commande        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  canal                VARCHAR(20) NOT NULL DEFAULT 'MAGASIN' CHECK (canal IN ('MAGASIN','TELEPHONE','EMAIL','LIVRAISON')),
  statut               VARCHAR(30) NOT NULL DEFAULT 'BROUILLON'
                       CHECK (statut IN ('BROUILLON','VALIDÉE','PAYÉE','PARTIELLEMENT_PAYÉE','ANNULÉE')),
  montant_total        NUMERIC(12,2) NOT NULL DEFAULT 0,
  remise_totale        NUMERIC(12,2) NOT NULL DEFAULT 0,
  reference_ordonnance VARCHAR(100), -- EXT : contrôle réglementaire (règle 14)
  prescripteur         VARCHAR(150), -- EXT
  id_client            BIGINT REFERENCES client(id_client),
  id_vendeur           BIGINT NOT NULL REFERENCES utilisateur(id_utilisateur),
  date_validation      TIMESTAMPTZ
);

CREATE TABLE ligne_commande (
  id_ligne      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_commande   BIGINT NOT NULL REFERENCES commande(id_commande),
  id_produit    BIGINT NOT NULL REFERENCES produit(id_produit),
  quantite      INTEGER NOT NULL CHECK (quantite > 0),
  prix_unitaire NUMERIC(12,2) NOT NULL CHECK (prix_unitaire >= 0),
  remise        NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (remise >= 0),
  montant_ligne NUMERIC(12,2) NOT NULL CHECK (montant_ligne >= 0)
);

CREATE TABLE affectation_lot (
  id_affectation   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id_ligne         BIGINT NOT NULL REFERENCES ligne_commande(id_ligne),
  id_lot           BIGINT NOT NULL REFERENCES lot(id_lot),
  quantite         INTEGER NOT NULL CHECK (quantite > 0),
  date_affectation TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============ Mouvements de stock ============
CREATE TABLE mouvement_stock (
  id_mouvement          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference_mouvement   VARCHAR(30) NOT NULL UNIQUE,
  type_mouvement        VARCHAR(30) NOT NULL
                        CHECK (type_mouvement IN ('ENTRÉE','SORTIE','AJUSTEMENT','RETOUR','DESTRUCTION','TRANSFERT')),
  sens                  SMALLINT NOT NULL CHECK (sens IN (-1, 0, 1)), -- EXT : +1 entrée, −1 sortie, 0 transfert
  quantite              INTEGER NOT NULL CHECK (quantite > 0),
  date_mouvement        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  motif                 TEXT,
  id_lot                BIGINT NOT NULL REFERENCES lot(id_lot),
  id_utilisateur        BIGINT NOT NULL REFERENCES utilisateur(id_utilisateur),
  id_reception          BIGINT REFERENCES reception(id_reception),
  id_commande           BIGINT REFERENCES commande(id_commande),
  id_emplacement_source BIGINT REFERENCES emplacement(id_emplacement), -- EXT (transfert)
  id_emplacement_dest   BIGINT REFERENCES emplacement(id_emplacement), -- EXT (transfert)
  CHECK ((type_mouvement IN ('ENTRÉE','RETOUR') AND sens = 1)
      OR (type_mouvement IN ('SORTIE','DESTRUCTION') AND sens = -1)
      OR (type_mouvement = 'AJUSTEMENT' AND sens IN (-1, 1))
      OR (type_mouvement = 'TRANSFERT' AND sens = 0))
);
CREATE INDEX mouvement_lot_idx ON mouvement_stock(id_lot, date_mouvement);

-- ============ 5.10 Facturation et paiements ============
CREATE TABLE facture (
  id_facture     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  numero_facture VARCHAR(30) NOT NULL UNIQUE,
  date_facture   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  montant_ht     NUMERIC(12,2) NOT NULL CHECK (montant_ht >= 0),
  taux_tva       NUMERIC(5,2) NOT NULL DEFAULT 0, -- EXT
  montant_ttc    NUMERIC(12,2) NOT NULL CHECK (montant_ttc >= montant_ht),
  statut         VARCHAR(30) NOT NULL DEFAULT 'ÉMISE' CHECK (statut IN ('ÉMISE','PARTIELLEMENT_PAYÉE','PAYÉE','ANNULÉE')),
  id_commande    BIGINT NOT NULL UNIQUE REFERENCES commande(id_commande)
);

CREATE TABLE paiement (
  id_paiement        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference_paiement VARCHAR(30) NOT NULL UNIQUE,
  montant            NUMERIC(12,2) NOT NULL CHECK (montant > 0),
  mode               VARCHAR(30) NOT NULL CHECK (mode IN ('ESPÈCES','MOBILE_MONEY','VIREMENT','CARTE','AUTRE')),
  reference_externe  VARCHAR(100), -- EXT : n° de transaction saisi manuellement
  date_paiement      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  statut             VARCHAR(30) NOT NULL DEFAULT 'VALIDÉ' CHECK (statut IN ('VALIDÉ','ANNULÉ')),
  id_facture         BIGINT NOT NULL REFERENCES facture(id_facture),
  id_utilisateur     BIGINT NOT NULL REFERENCES utilisateur(id_utilisateur)
);

-- EXT : journal d'audit (changements de statut de lot, validations, annulations)
CREATE TABLE journal_audit (
  id_journal     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  date_action    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  id_utilisateur BIGINT REFERENCES utilisateur(id_utilisateur),
  action         VARCHAR(60) NOT NULL,
  entite         VARCHAR(40) NOT NULL,
  id_entite      BIGINT,
  details        JSONB
);
CREATE INDEX journal_entite_idx ON journal_audit(entite, id_entite);

-- ============ Garde-fous en base ============
-- Règles 2, 13 et 4.9.1 : un code métier ne change jamais.
CREATE FUNCTION interdire_modif_code() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE col text := TG_ARGV[0];
BEGIN
  IF to_jsonb(NEW) ->> col IS DISTINCT FROM to_jsonb(OLD) ->> col THEN
    RAISE EXCEPTION 'Le code % est figé et ne peut pas être modifié', col USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER produit_code_fige     BEFORE UPDATE ON produit      FOR EACH ROW EXECUTE FUNCTION interdire_modif_code('code_produit');
CREATE TRIGGER produit_seg_mole_fige BEFORE UPDATE ON produit      FOR EACH ROW EXECUTE FUNCTION interdire_modif_code('segment_mole');
CREATE TRIGGER produit_seg_dose_fige BEFORE UPDATE ON produit      FOR EACH ROW EXECUTE FUNCTION interdire_modif_code('segment_dose');
CREATE TRIGGER lot_code_fige         BEFORE UPDATE ON lot          FOR EACH ROW EXECUTE FUNCTION interdire_modif_code('numero_lot');
CREATE TRIGGER lot_produit_fige      BEFORE UPDATE ON lot          FOR EACH ROW EXECUTE FUNCTION interdire_modif_code('id_produit');
CREATE TRIGGER fournisseur_code_fige BEFORE UPDATE ON fournisseur  FOR EACH ROW EXECUTE FUNCTION interdire_modif_code('code_fournisseur');
CREATE TRIGGER client_code_fige      BEFORE UPDATE ON client       FOR EACH ROW EXECUTE FUNCTION interdire_modif_code('code_client');
CREATE TRIGGER bc_code_fige          BEFORE UPDATE ON bon_commande FOR EACH ROW EXECUTE FUNCTION interdire_modif_code('reference_bc');
CREATE TRIGGER vente_code_fige       BEFORE UPDATE ON commande     FOR EACH ROW EXECUTE FUNCTION interdire_modif_code('reference_commande');
CREATE TRIGGER facture_code_fige     BEFORE UPDATE ON facture      FOR EACH ROW EXECUTE FUNCTION interdire_modif_code('numero_facture');

-- Règle 11 : les mouvements validés ne sont ni modifiés ni supprimés.
CREATE FUNCTION interdire_modif_historique() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% : historique non modifiable ; enregistrez un contre-mouvement', TG_TABLE_NAME
    USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER mouvement_immuable BEFORE UPDATE OR DELETE ON mouvement_stock FOR EACH ROW EXECUTE FUNCTION interdire_modif_historique();
CREATE TRIGGER affectation_immuable BEFORE UPDATE OR DELETE ON affectation_lot FOR EACH ROW EXECUTE FUNCTION interdire_modif_historique();
CREATE TRIGGER journal_immuable BEFORE UPDATE OR DELETE ON journal_audit FOR EACH ROW EXECUTE FUNCTION interdire_modif_historique();
