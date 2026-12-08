-- L'agrément saisi par un client lui-même sur la boutique doit être vérifié par l'équipe
-- avant d'ouvrir l'accès aux produits réservés aux professionnels (stupéfiants, psychotropes)
-- et la dispense d'ordonnance individuelle.
ALTER TABLE client ADD COLUMN agrement_verifie BOOLEAN NOT NULL DEFAULT TRUE;

-- Comptes créés sur la boutique avec un agrément déclaré : jamais vérifiés jusqu'ici.
UPDATE client SET agrement_verifie = FALSE
 WHERE mot_de_passe_hash IS NOT NULL AND numero_agrement IS NOT NULL;
