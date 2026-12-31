/**
 * Données de démonstration — entièrement fictives (aucune donnée réelle de client ou de fournisseur).
 * Tout passe par les services métier : codes, lots, mouvements et factures sont générés comme en production.
 * Seule exception : les dates sont antidatées pour simuler un mois d'activité.
 *
 * Usage : npm run seed            (refuse si la base contient déjà des produits)
 *         npm run seed -- --reset (vide le schéma puis recharge)
 */
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { getPool, closePool, tx, one } from './db.js';
import { migrate } from './migrate.js';
import { hashPassword } from './auth.js';
import { creerClient, creerFournisseur, creerProduit } from './services/referentiels.js';
import { creerBonCommande, validerBonCommande, creerReception } from './services/achats.js';
import { creerVente, validerVente, enregistrerPaiement, annulerVente } from './services/ventes.js';
import { changerStatutLot, transfererLot } from './services/stock.js';

// PRNG déterministe : la démo est identique à chaque chargement.
let graine = 20261121;
const alea = () => ((graine = (graine * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const entre = (a: number, b: number) => a + Math.floor(alea() * (b - a + 1));
const choix = <T>(t: T[]) => t[Math.floor(alea() * t.length)];

const jour = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const instant = (n: number, heure = 10) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  d.setUTCHours(heure, entre(0, 59), entre(0, 59), 0);
  return d.toISOString();
};

export const MOT_DE_PASSE_DEMO = process.env.SEED_PASSWORD ?? 'TrustPharma2026!';

async function antidater(db: pg.PoolClient, sql: string, params: unknown[]) {
  await db.query(sql, params);
}

export async function seed(pool: pg.Pool) {
  const existe = await one(pool, 'SELECT COUNT(*)::int AS n FROM produit');
  if (existe.n > 0) throw new Error('La base contient déjà des produits : utilisez --reset pour recharger la démo');

  // ------------------------------------------------ Utilisateurs
  const hash = await hashPassword(MOT_DE_PASSE_DEMO);
  const users: Record<string, number> = {};
  for (const [login, nom, prenom, role] of [
    ['admin', 'Mbala', 'Grâce', 'ADMINISTRATEUR'],
    ['achats', 'Kalonji', 'Patrick', 'RESPONSABLE_ACHATS'],
    ['magasin', 'Ilunga', 'Joël', 'MAGASINIER'],
    ['vendeur', 'Nsimba', 'Ruth', 'VENDEUR'],
    ['direction', 'Mukendi', 'Esther', 'RESPONSABLE'],
    ['livreur', 'Tshibangu', 'Didier', 'LIVREUR'],
    ['compta', 'Mwamba', 'Claire', 'COMPTABLE'],
  ]) {
    const u = await one(pool, `INSERT INTO utilisateur (login, mot_de_passe_hash, nom, prenom, email)
      VALUES ($1,$2,$3,$4,$5) RETURNING id_utilisateur`, [login, hash, nom, prenom, `${login}@trustpharma.example`]);
    await pool.query('INSERT INTO utilisateur_role SELECT $1, id_role FROM role WHERE libelle = $2', [u.id_utilisateur, role]);
    users[login] = u.id_utilisateur;
  }

  // ------------------------------------------------ Entrepôt et emplacements
  const ent = await one(pool, `INSERT INTO entrepot (code_entrepot, nom, adresse) VALUES ('KIN-01', 'Entrepôt central', 'Avenue de l''Exemple 12, Kinshasa') RETURNING id_entrepot`);
  const emp: Record<string, number> = {};
  for (const [code, zone, froid] of [
    ['A-01-01', 'Comprimés', false], ['A-01-02', 'Comprimés', false], ['A-02-01', 'Gélules', false], ['A-02-02', 'Gélules', false],
    ['B-01-01', 'Sirops et gouttes', false], ['B-02-01', 'Injectables', false], ['C-01-01', 'Dermatologie', false],
    ['FROID-01', 'Chambre froide 2-8 °C', true], ['QUAR-01', 'Quarantaine', false],
  ] as const) {
    const e = await one(pool, 'INSERT INTO emplacement (id_entrepot, code_emplacement, zone, temperature_controlee) VALUES ($1,$2,$3,$4) RETURNING id_emplacement', [ent.id_entrepot, code, zone, froid]);
    emp[code] = e.id_emplacement;
  }

  // ------------------------------------------------ Référentiel
  const id = async (table: string, col: string, code: string, pk: string) => (await one(pool, `SELECT ${pk} AS id FROM ${table} WHERE ${col} = $1`, [code])).id;
  const cat = (c: string) => id('categorie', 'code_categorie', c, 'id_categorie');
  const forme = (c: string) => id('forme_pharmaceutique', 'code_forme', c, 'id_forme');
  const labos: number[] = [];
  for (const [nom, pays] of [['Laboratoires Horizon', 'Inde'], ['Medisud Génériques', 'Maroc'], ['Atlas Pharmaceutique', 'France'], ['Kivu BioLab', 'RD Congo']])
    labos.push((await one(pool, 'INSERT INTO laboratoire (nom, pays) VALUES ($1,$2) RETURNING id_laboratoire', [nom, pays])).id_laboratoire);

  type P = { designation: string; dci?: string; seg?: string; dose?: number; cat: string; forme: string; prix: number; achat: number;
    seuil: number; ordo?: boolean; classe?: string; froid?: boolean; emp: string };
  const catalogue: P[] = [
    { designation: 'Paracétamol 500 mg, boîte de 20', dci: 'Paracétamol', dose: 500, cat: 'ANL', forme: 'CP', prix: 2500, achat: 1150, seuil: 200, emp: 'A-01-01' },
    { designation: 'Amoxicilline 1 g, boîte de 12', dci: 'Amoxicilline', dose: 1000, cat: 'ATB', forme: 'GE', prix: 7800, achat: 4200, seuil: 120, ordo: true, emp: 'A-02-01' },
    { designation: 'Sirop toux enfant 125 ml', seg: 'TOUX', cat: 'PED', forme: 'SI', prix: 5600, achat: 2900, seuil: 60, emp: 'B-01-01' },
    { designation: 'Ibuprofène 400 mg, boîte de 30', dci: 'Ibuprofène', dose: 400, cat: 'ANL', forme: 'CP', prix: 3900, achat: 1800, seuil: 150, emp: 'A-01-01' },
    { designation: 'Oméprazole 20 mg, boîte de 28', dci: 'Oméprazole', dose: 20, cat: 'GAS', forme: 'GE', prix: 6200, achat: 2700, seuil: 80, emp: 'A-02-02' },
    { designation: 'Vitamine C 500 mg, tube de 20', seg: 'VITC', dose: 500, cat: 'VIT', forme: 'CP', prix: 3200, achat: 1300, seuil: 100, emp: 'A-01-02' },
    { designation: 'Artéméther/Luméfantrine 20/120 mg, boîte de 24', seg: 'ARLU', cat: 'PAL', forme: 'CP', prix: 9500, achat: 5100, seuil: 250, emp: 'A-01-02' },
    { designation: 'Solution injectable NaCl 0,9 % 500 ml', seg: 'NACL', cat: 'URG', forme: 'IN', prix: 4800, achat: 2600, seuil: 90, emp: 'B-02-01' },
    { designation: 'Metformine 850 mg, boîte de 30', dci: 'Metformine', dose: 850, cat: 'DIA', forme: 'CP', prix: 5400, achat: 2300, seuil: 100, ordo: true, emp: 'A-01-01' },
    { designation: 'Insuline humaine rapide 100 UI/ml', dci: 'Insuline', cat: 'DIA', forme: 'IN', prix: 28500, achat: 17800, seuil: 25, ordo: true, froid: true, emp: 'FROID-01' },
    { designation: 'Salbutamol 100 µg, aérosol', dci: 'Salbutamol', cat: 'PNE', forme: 'SP', prix: 11200, achat: 6400, seuil: 40, ordo: true, emp: 'B-01-01' },
    { designation: 'Diclofénac gel 1 %, tube de 50 g', dci: 'Diclofénac', cat: 'AIN', forme: 'CR', prix: 4700, achat: 2100, seuil: 50, emp: 'C-01-01' },
    { designation: 'Ciprofloxacine collyre 0,3 %', dci: 'Ciprofloxacine', cat: 'OPH', forme: 'GT', prix: 6900, achat: 3400, seuil: 30, ordo: true, emp: 'B-01-01' },
    { designation: 'Crème hydrocortisone 1 %, 30 g', dci: 'Hydrocortisone', cat: 'DER', forme: 'CR', prix: 5100, achat: 2400, seuil: 40, emp: 'C-01-01' },
    { designation: 'Quinine 300 mg, boîte de 20', dci: 'Quinine', dose: 300, cat: 'PAL', forme: 'CP', prix: 6400, achat: 3100, seuil: 80, emp: 'A-01-02' },
    { designation: 'Morphine 10 mg/ml injectable', dci: 'Morphine', dose: 10, cat: 'URG', forme: 'IN', prix: 18500, achat: 11000, seuil: 10, ordo: true, classe: 'STUPEFIANT', emp: 'B-02-01' },
  ];
  const produits: (P & { id: number })[] = [];
  for (const [i, p] of catalogue.entries()) {
    const r = await tx(async (c) => creerProduit(c, {
      designation: p.designation, dci: p.dci ?? null, segment_mole: p.seg ?? null, dosage_mg: p.dose ?? null,
      id_categorie: await cat(p.cat), id_forme: await forme(p.forme), id_laboratoire: labos[i % labos.length],
      sur_ordonnance: !!p.ordo, classe_reglementaire: p.classe ?? null, prix_vente: p.prix, seuil_min: p.seuil,
      seuil_reappro: Math.round(p.seuil * 1.5), stock_securite: Math.round(p.seuil / 2),
      temperature_min: p.froid ? 2 : null, temperature_max: p.froid ? 8 : 30,
      numero_amm: `AMM-DEMO-${String(i + 1).padStart(4, '0')}`,
    }));
    produits.push({ ...p, id: r.id_produit });
  }
  // Une variante de marque : même molécule, dosage et forme → suffixe -2.
  const marque = await tx(async (c) => creerProduit(c, {
    designation: 'Paracétamol 500 mg effervescent (marque B)', dci: 'Paracétamol', dosage_mg: 500,
    id_categorie: await cat('ANL'), id_forme: await forme('CP'), prix_vente: 3300, seuil_min: 40, temperature_max: 30,
  }));
  produits.push({ ...catalogue[0], designation: marque.designation, prix: 3300, achat: 1600, seuil: 40, id: marque.id_produit });
  const P = (code: string) => produits.find((p) => p.designation.startsWith(code))!;

  // ------------------------------------------------ Fournisseurs
  const fournisseurs = [
    await tx((c) => creerFournisseur(c, { raison_sociale: 'Tropic Médical Distribution', contact: 'Service commandes', telephone: '+243 000 000 101', delai_livraison_jours: 10, adresse: 'Zone industrielle fictive, Kinshasa' })),
    await tx((c) => creerFournisseur(c, { raison_sociale: 'Shalom Pharma Import', contact: 'Service export', telephone: '+243 000 000 102', delai_livraison_jours: 21 })),
    await tx((c) => creerFournisseur(c, { raison_sociale: 'Phénix Kin Pharma', segment_nom: 'PHKN', contact: 'Accueil', telephone: '+243 000 000 103', delai_livraison_jours: 5 })),
  ];
  for (const [i, p] of produits.entries()) {
    const fs = [fournisseurs[i % 3], fournisseurs[(i + 1) % 3]];
    for (const [k, f] of fs.entries())
      await pool.query(`INSERT INTO produit_fournisseur (id_produit, id_fournisseur, prix_achat_reference, reference_fournisseur, delai_livraison_jours)
        VALUES ($1,$2,$3,$4,$5)`, [p.id, f.id_fournisseur, Math.round(p.achat * (1 + k * 0.06)), `REF-${f.code_fournisseur.slice(4, 8)}-${100 + i}`, f.delai_livraison_jours]);
  }

  // ------------------------------------------------ Clients
  const officines = ['Pharmacie de la Gare', 'Pharmacie du Marché Central', 'Pharmacie Bon Secours', 'Pharmacie Les Palmiers', 'Pharmacie Espoir', 'Centre de santé Mapendo'];
  const clientsB2B = [];
  for (const [i, nom] of officines.entries())
    clientsB2B.push(await tx((c) => creerClient(c, { type_client: 'B2B', raison_sociale: nom, numero_agrement: `AGR-DEMO-${String(i + 1).padStart(3, '0')}`, telephone: `+243 000 000 2${String(i).padStart(2, '0')}`, adresse: `Commune fictive n° ${i + 1}, Kinshasa` })));
  // Démo : agréments des officines déjà vérifiés par la direction.
  await pool.query(`UPDATE client SET agrement_verifie = TRUE, date_verification_agrement = NOW(), id_verificateur_agrement = $1
    WHERE numero_agrement IS NOT NULL`, [users.direction]);
  const clientsB2C = [];
  for (const [nom, prenom] of [['Lukusa', 'Aline'], ['Tshibanda', 'Marc'], ['Ngoy', 'Sarah']])
    clientsB2C.push(await tx((c) => creerClient(c, { type_client: 'B2C', nom, prenom })));

  // ------------------------------------------------ Achats et réceptions (antidatés)
  type LigneAchat = [P & { id: number }, number];
  const achats: { f: any; jours: number; lignes: LigneAchat[]; reception: 'totale' | 'partielle' | 'aucune' | 'brouillon'; fab: string }[] = [
    { f: fournisseurs[0], jours: -58, fab: '2025-09-15', reception: 'totale', lignes: [[P('Paracétamol 500 mg, boîte'), 900], [P('Ibuprofène'), 500], [P('Vitamine C'), 400], [P('Oméprazole'), 260], [P('Diclofénac'), 260]] },
    { f: fournisseurs[1], jours: -50, fab: '2025-10-03', reception: 'totale', lignes: [[P('Amoxicilline'), 420], [P('Artéméther'), 700], [P('Quinine'), 240], [P('Metformine'), 300], [P('Salbutamol'), 90]] },
    { f: fournisseurs[2], jours: -41, fab: '2025-11-20', reception: 'totale', lignes: [[P('Insuline'), 110], [P('Solution injectable'), 260], [P('Sirop toux'), 320], [P('Ciprofloxacine'), 120], [P('Crème hydrocortisone'), 170], [P('Morphine'), 20], [P('Paracétamol 500 mg effervescent'), 120]] },
    { f: fournisseurs[0], jours: -16, fab: '2026-02-11', reception: 'partielle', lignes: [[P('Paracétamol 500 mg, boîte'), 600], [P('Artéméther'), 400], [P('Amoxicilline'), 200]] },
    { f: fournisseurs[2], jours: -4, fab: '2026-03-01', reception: 'aucune', lignes: [[P('Insuline'), 40], [P('Oméprazole'), 150]] },
    { f: fournisseurs[1], jours: -1, fab: '2026-03-01', reception: 'brouillon', lignes: [[P('Salbutamol'), 120], [P('Ciprofloxacine'), 80], [P('Metformine'), 200]] },
  ];

  const lotsRecus: { id_lot: number; produit: number }[] = [];
  for (const a of achats) {
    await tx(async (c) => {
      const bc = await creerBonCommande(c, { id_fournisseur: a.f.id_fournisseur, date_livraison_prevue: jour(a.jours + (a.f.delai_livraison_jours ?? 7)), lignes: a.lignes.map(([p, q]) => ({ id_produit: p.id, quantite_commandee: q, prix_achat: p.achat })) }, users.achats);
      await antidater(c, 'UPDATE bon_commande SET date_bc = $2 WHERE id_bc = $1', [bc.id_bc, instant(a.jours, 8)]);
      if (a.reception === 'brouillon') return;
      await validerBonCommande(c, bc.id_bc, users.direction);
      await antidater(c, 'UPDATE bon_commande SET date_validation = $2 WHERE id_bc = $1', [bc.id_bc, instant(a.jours, 15)]);
      if (a.reception === 'aucune') return;

      const lignes = bc.lignes.flatMap((l: any, i: number) => {
        const p = produits.find((x) => x.id === l.id_produit)!;
        const qTotale = a.reception === 'partielle' && i === 0 ? Math.round(l.quantite_commandee * 0.6) : l.quantite_commandee;
        const peremption = (mois: number) => jour(mois * 30 + entre(-10, 10));
        // Les gros volumes arrivent en deux lots aux péremptions différentes (FEFO visible).
        if (qTotale >= 400) {
          const q1 = Math.round(qTotale * 0.35);
          return [
            { id_ligne_bc: l.id_ligne_bc, quantite_recue: q1, date_fabrication: a.fab, date_peremption: peremption(a.jours < -45 ? 2 : 9), id_emplacement: emp[p.emp], numero_lot_fabricant: `MF${entre(10000, 99999)}` },
            { id_ligne_bc: l.id_ligne_bc, quantite_recue: qTotale - q1, date_fabrication: a.fab, date_peremption: peremption(entre(14, 26)), id_emplacement: emp[p.emp], numero_lot_fabricant: `MF${entre(10000, 99999)}` },
          ];
        }
        const refus = p.designation.startsWith('Sirop') ? 6 : 0;
        return [{ id_ligne_bc: l.id_ligne_bc, quantite_recue: qTotale - refus, quantite_refusee: refus, motif_refus: refus ? 'Flacons endommagés au transport' : null,
          date_fabrication: a.fab, date_peremption: peremption(p.designation.startsWith('Crème') ? 1 : entre(8, 24)), id_emplacement: emp[p.emp], numero_lot_fabricant: `MF${entre(10000, 99999)}` }];
      });
      const rec = await creerReception(c, { id_bc: bc.id_bc, numero_bl: `BL-${entre(1000, 9999)}`, lignes }, users.magasin);
      const quand = instant(a.jours + 6, 9);
      await antidater(c, 'UPDATE reception SET date_reception = $2 WHERE id_reception = $1', [rec.id_reception, quand]);
      await antidater(c, 'UPDATE lot SET date_creation = $2 WHERE id_lot IN (SELECT id_lot FROM ligne_reception WHERE id_reception = $1)', [rec.id_reception, quand]);
      await antidater(c, 'UPDATE mouvement_stock SET date_mouvement = $2 WHERE id_reception = $1', [rec.id_reception, quand]);
      for (const l of rec.lignes) lotsRecus.push({ id_lot: l.id_lot, produit: produits.find((p) => p.designation === l.designation)?.id ?? 0 });
    });
  }

  // ------------------------------------------------ Ventes sur 30 jours (antidatées)
  const vendus = produits.filter((p) => !p.classe);
  for (let j = -29; j <= 0; j++) {
    const nb = j === 0 ? 3 : entre(0, 3) + (new Date(jour(j)).getUTCDay() % 6 === 0 ? 0 : 1);
    for (let k = 0; k < nb; k++) {
      const b2b = alea() < 0.65;
      const client = b2b ? choix(clientsB2B) : alea() < 0.5 ? choix(clientsB2C) : null;
      const nbLignes = b2b ? entre(2, 5) : entre(1, 2);
      const lignes = new Map<number, number>();
      for (let n = 0; n < nbLignes; n++) {
        const p = choix(b2b ? vendus : vendus.filter((x) => !x.ordo || alea() < 0.3));
        lignes.set(p.id, b2b ? entre(10, 60) : entre(1, 4));
      }
      const ordo = !b2b && [...lignes.keys()].some((idp) => produits.find((p) => p.id === idp)!.ordo);
      const derniere = j === 0 && k === nb - 1;
      try {
        await tx(async (c) => {
          const v = await creerVente(c, {
            id_client: client?.id_client ?? null, canal: b2b ? choix(['TELEPHONE', 'MAGASIN', 'EMAIL', 'LIVRAISON'] as const) : 'MAGASIN',
            reference_ordonnance: ordo ? `ORD-DEMO-${entre(100, 999)}` : null, prescripteur: ordo ? 'Dr Exemple (fictif)' : null,
            lignes: [...lignes].map(([id_produit, quantite]) => ({ id_produit, quantite, remise: b2b && quantite > 40 ? 2000 : 0 })),
          }, users.vendeur);
          const quand = instant(j, entre(8, 17));
          await antidater(c, 'UPDATE commande SET date_commande = $2 WHERE id_commande = $1', [v.id_commande, quand]);
          if (derniere) return; // une vente laissée en brouillon
          const val = await validerVente(c, v.id_commande, users.vendeur);
          await antidater(c, 'UPDATE commande SET date_validation = $2 WHERE id_commande = $1', [v.id_commande, quand]);
          await antidater(c, 'UPDATE facture SET date_facture = $2 WHERE id_commande = $1', [v.id_commande, quand]);
          await antidater(c, 'UPDATE mouvement_stock SET date_mouvement = $2 WHERE id_commande = $1', [v.id_commande, quand]);
          await antidater(c, 'UPDATE affectation_lot SET date_affectation = $2 WHERE id_ligne IN (SELECT id_ligne FROM ligne_commande WHERE id_commande = $1)', [v.id_commande, quand]);
          if (j === -12 && k === 0) { await annulerVente(c, v.id_commande, 'Commande en double (démo)', users.vendeur); return; }
          const r = alea();
          const ttc = val.facture.montant_ttc;
          const mode = b2b ? choix(['VIREMENT', 'MOBILE_MONEY', 'ESPÈCES'] as const) : choix(['ESPÈCES', 'MOBILE_MONEY', 'CARTE'] as const);
          if (r < 0.72 || j < -20) {
            await enregistrerPaiement(c, { id_facture: val.facture.id_facture, montant: ttc, mode, reference_externe: mode === 'MOBILE_MONEY' ? `MM-${entre(100000, 999999)}` : null }, users.compta);
          } else if (r < 0.88) {
            await enregistrerPaiement(c, { id_facture: val.facture.id_facture, montant: Math.round(ttc * 0.4), mode }, users.compta);
          }
          await antidater(c, 'UPDATE paiement SET date_paiement = $2 WHERE id_facture = $1', [val.facture.id_facture, quand]);
        });
      } catch (e: any) {
        if (e?.status !== 409) throw e; // rupture ponctuelle : la vente est simplement ignorée
      }
    }
  }

  // ------------------------------------------------ Événements qualité
  await tx(async (c) => {
    const lotQuar = await one(c, `SELECT l.id_lot FROM lot l JOIN produit p USING (id_produit) WHERE p.code_produit LIKE 'GAS-OMEP%' AND quantite_disponible > 0 ORDER BY id_lot LIMIT 1`);
    if (lotQuar) {
      await changerStatutLot(c, lotQuar.id_lot, 'QUARANTAINE', 'Écart de température signalé par le transporteur', users.magasin);
      await transfererLot(c, lotQuar.id_lot, emp['QUAR-01'], 'Isolement en zone quarantaine', users.magasin);
    }
    const lotRappel = await one(c, `SELECT l.id_lot FROM lot l JOIN produit p USING (id_produit) WHERE p.code_produit LIKE 'PNE-SALB%' AND quantite_disponible > 0 ORDER BY id_lot LIMIT 1`);
    if (lotRappel) await changerStatutLot(c, lotRappel.id_lot, 'RAPPELÉ', 'Rappel fabricant (démo) : défaut de valve', users.direction);
  });

  return { utilisateurs: Object.keys(users), produits: produits.length };
}

/** Charge la démo dans une base déjà migrée. */
export async function chargerDemo(pool: pg.Pool) {
  // Démo uniquement : les triggers d'immuabilité sont suspendus le temps d'antidater les mouvements.
  await pool.query('ALTER TABLE mouvement_stock DISABLE TRIGGER mouvement_immuable');
  await pool.query('ALTER TABLE affectation_lot DISABLE TRIGGER affectation_immuable');
  try {
    return await seed(pool);
  } finally {
    await pool.query('ALTER TABLE mouvement_stock ENABLE TRIGGER mouvement_immuable');
    await pool.query('ALTER TABLE affectation_lot ENABLE TRIGGER affectation_immuable');
  }
}

/** Démo en ligne (DEMO_AUTO=true) : remplit la base au premier démarrage, jamais ensuite. */
export async function chargerDemoSiVide(pool: pg.Pool) {
  const { n } = await one(pool, 'SELECT (SELECT COUNT(*) FROM produit)::int + (SELECT COUNT(*) FROM utilisateur WHERE actif)::int AS n');
  if (n > 0) return;
  if ((process.env.SEED_PASSWORD ?? '').length < 10) throw new Error('DEMO_AUTO demande SEED_PASSWORD (10 caractères minimum) : le mot de passe par défaut est public');
  const r = await chargerDemo(pool);
  console.log(`Démo chargée : ${r.produits} produits.`);
}

async function main() {
  const pool = getPool();
  try {
    if (process.argv.includes('--reset')) await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await migrate(pool);
    const r = await chargerDemo(pool);
    console.log(`Démo chargée : ${r.produits} produits. Comptes : ${r.utilisateurs.join(', ')} — mot de passe : ${MOT_DE_PASSE_DEMO}`);
  } finally {
    await closePool();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
