-- Paiement à la livraison : le livreur déclare ce qu'il a encaissé en confirmant la remise ;
-- le comptable le confirme quand l'argent lui est remis (le paiement est alors enregistré).
ALTER TABLE livraison
  ADD COLUMN IF NOT EXISTS montant_encaisse NUMERIC(14,2) CHECK (montant_encaisse > 0),
  ADD COLUMN IF NOT EXISTS mode_encaissement VARCHAR(20) CHECK (mode_encaissement IN ('ESPÈCES', 'MOBILE_MONEY')),
  ADD COLUMN IF NOT EXISTS id_paiement_remise BIGINT REFERENCES paiement(id_paiement),
  ADD COLUMN IF NOT EXISTS date_remise_comptable TIMESTAMPTZ;

ALTER TABLE livraison DROP CONSTRAINT IF EXISTS livraison_encaissement_complet;
ALTER TABLE livraison ADD CONSTRAINT livraison_encaissement_complet
  CHECK ((montant_encaisse IS NULL) = (mode_encaissement IS NULL));

CREATE INDEX IF NOT EXISTS livraison_a_remettre_idx ON livraison (id_livreur)
  WHERE montant_encaisse IS NOT NULL AND id_paiement_remise IS NULL;
