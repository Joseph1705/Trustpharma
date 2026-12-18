-- Séparation des tâches (feuille de route des rôles, étapes 1 et 2) :
-- celui qui vend n'encaisse plus, celui qui prépare ne remet plus le colis,
-- et l'agrément qui ouvre les stupéfiants est vérifié par un responsable sur justificatif.

-- ============ Nouveaux rôles ============
INSERT INTO role (libelle, description) VALUES
  ('LIVREUR', 'Livreur : ses livraisons uniquement, confirmation de remise par le code du client'),
  ('COMPTABLE', 'Comptable : encaissements, factures, impayés et avoirs')
ON CONFLICT (libelle) DO NOTHING;
UPDATE role SET description = 'Vendeur : clients et ventes' WHERE libelle = 'VENDEUR';
UPDATE role SET description = 'Responsable : validations, agréments, réclamations, annulations, pilotage' WHERE libelle = 'RESPONSABLE';

-- ============ Livreur rattaché à un compte ============
-- Le nom libre (colonne livreur) reste pour l'affichage et l'historique des livraisons déjà faites.
ALTER TABLE livraison ADD COLUMN id_livreur BIGINT REFERENCES utilisateur(id_utilisateur);
CREATE INDEX livraison_livreur_idx ON livraison (id_livreur, statut);

-- ============ Annulation d'un paiement ============
ALTER TABLE paiement ADD COLUMN motif_annulation TEXT;
ALTER TABLE paiement ADD COLUMN date_annulation TIMESTAMPTZ;
ALTER TABLE paiement ADD COLUMN id_annule_par BIGINT REFERENCES utilisateur(id_utilisateur);
ALTER TABLE paiement ADD CONSTRAINT paiement_annulation_complete
  CHECK (statut <> 'ANNULÉ' OR (motif_annulation IS NOT NULL AND date_annulation IS NOT NULL AND id_annule_par IS NOT NULL));

-- ============ Justificatif d'agrément ============
-- Scan de l'agrément (image ou PDF), conservé en base pour suivre les sauvegardes.
CREATE TABLE client_justificatif (
  id_client  BIGINT PRIMARY KEY REFERENCES client(id_client),
  type_mime  VARCHAR(20) NOT NULL CHECK (type_mime IN ('image/jpeg','image/png','image/webp','application/pdf')),
  contenu    BYTEA NOT NULL,
  taille     INTEGER NOT NULL CHECK (taille > 0 AND taille <= 2097152),
  date_depot TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  id_depose_par BIGINT NOT NULL REFERENCES utilisateur(id_utilisateur)
);
ALTER TABLE client ADD COLUMN date_verification_agrement TIMESTAMPTZ;
ALTER TABLE client ADD COLUMN id_verificateur_agrement BIGINT REFERENCES utilisateur(id_utilisateur);
-- Désormais, un agrément saisi n'est jamais vérifié d'office : seul un responsable le vérifie.
ALTER TABLE client ALTER COLUMN agrement_verifie SET DEFAULT FALSE;
