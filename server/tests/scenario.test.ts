import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type pg from 'pg';
import type { Agent } from 'supertest';
import { resetDb, creerUtilisateur, agent, fin, dansJours } from './helpers.js';

let pool: pg.Pool;
let admin: Agent, achats: Agent, magasin: Agent, vendeur: Agent, resp: Agent, compta: Agent;
const ids: Record<string, number> = {};
const annee = new Date().getUTCFullYear();

beforeAll(async () => {
  pool = await resetDb();
  await creerUtilisateur(pool, 'admin', ['ADMINISTRATEUR']);
  await creerUtilisateur(pool, 'achats', ['RESPONSABLE_ACHATS']);
  await creerUtilisateur(pool, 'magasin', ['MAGASINIER']);
  await creerUtilisateur(pool, 'vendeur', ['VENDEUR']);
  await creerUtilisateur(pool, 'resp', ['RESPONSABLE']);
  await creerUtilisateur(pool, 'compta', ['COMPTABLE']);
  [admin, achats, magasin, vendeur, resp, compta] = await Promise.all(['admin', 'achats', 'magasin', 'vendeur', 'resp', 'compta'].map(agent));
  const e = await pool.query(`INSERT INTO entrepot (code_entrepot, nom) VALUES ('KIN-01','Entrepôt central') RETURNING id_entrepot`);
  const a = await pool.query(`INSERT INTO emplacement (id_entrepot, code_emplacement) VALUES ($1,'A-01-01') RETURNING id_emplacement`, [e.rows[0].id_entrepot]);
  const f = await pool.query(`INSERT INTO emplacement (id_entrepot, code_emplacement, temperature_controlee) VALUES ($1,'FROID-01', true) RETURNING id_emplacement`, [e.rows[0].id_entrepot]);
  ids.empA = a.rows[0].id_emplacement;
  ids.empFroid = f.rows[0].id_emplacement;
});
afterAll(fin);

const cat = async (code: string) => (await pool.query('SELECT id_categorie FROM categorie WHERE code_categorie = $1', [code])).rows[0].id_categorie;
const forme = async (code: string) => (await pool.query('SELECT id_forme FROM forme_pharmaceutique WHERE code_forme = $1', [code])).rows[0].id_forme;

describe('authentification et rôles', () => {
  it('refuse un mauvais mot de passe et les requêtes anonymes', async () => {
    const { default: request } = await import('supertest');
    const { createApp } = await import('../src/app.js');
    const r = await request(createApp()).post('/api/auth/login').send({ login: 'admin', mot_de_passe: 'faux' });
    expect(r.status).toBe(401);
    expect((await request(createApp()).get('/api/produits')).status).toBe(401);
  });
  it('un vendeur ne peut pas créer de produit', async () => {
    const r = await vendeur.post('/api/produits').send({ designation: 'X', id_categorie: 1, id_forme: 1 });
    expect(r.status).toBe(403);
  });
});

describe('entrepôts', () => {
  it('l’administrateur crée, modifie et désactive un entrepôt ; un magasinier ne peut pas', async () => {
    expect((await magasin.post('/api/entrepots').send({ code_entrepot: 'LUB-01', nom: 'Lubumbashi' })).status).toBe(403);
    const c = await admin.post('/api/entrepots').send({ code_entrepot: 'lub-01', nom: 'Dépôt Lubumbashi', adresse: 'Av. X' });
    expect(c.status).toBe(201);
    expect(c.body.code_entrepot).toBe('LUB-01');
    expect((await admin.post('/api/entrepots').send({ code_entrepot: 'LUB-01', nom: 'Doublon' })).status).toBe(409);
    const liste = await magasin.get('/api/entrepots');
    expect(liste.body.find((e: any) => e.code_entrepot === 'LUB-01').nb_emplacements).toBe(0);
    expect((await magasin.post('/api/emplacements').send({ id_entrepot: c.body.id_entrepot, code_emplacement: 'B-01' })).status).toBe(201);
    const m = await admin.put(`/api/entrepots/${c.body.id_entrepot}`).send({ nom: 'Dépôt Lubumbashi 2', adresse: null, actif: false });
    expect(m.status).toBe(200);
    expect(m.body.actif).toBe(false);
    const e = await magasin.post('/api/emplacements').send({ id_entrepot: c.body.id_entrepot, code_emplacement: 'B-02' });
    expect(e.status).toBe(400);
  });
});

describe('scénario de validation end-to-end (section 9)', () => {
  it('1. crée fournisseur et produits avec les codes du référentiel', async () => {
    const f = await admin.post('/api/fournisseurs').send({ raison_sociale: 'Tropical Pharma SARL', delai_livraison_jours: 7 });
    expect(f.status).toBe(201);
    expect(f.body.code_fournisseur).toBe('FOU-TROP-01');
    const f2 = await admin.post('/api/fournisseurs').send({ raison_sociale: 'Tropicana Distribution' });
    expect(f2.body.code_fournisseur).toBe('FOU-TROP-02');
    ids.fournisseur = f.body.id_fournisseur;

    const para = await achats.post('/api/produits').send({
      designation: 'Paracétamol 500 mg', dci: 'Paracétamol', dosage_mg: 500, id_categorie: await cat('ANL'), id_forme: await forme('CP'),
      prix_vente: 2500, seuil_min: 50,
    });
    expect(para.status).toBe(201);
    expect(para.body.code_produit).toBe('ANL-PARA-0500-CP');
    ids.para = para.body.id_produit;

    const para2 = await achats.post('/api/produits').send({
      designation: 'Doliprane 500 mg', dci: 'Paracétamol', dosage_mg: 500, id_categorie: await cat('ANL'), id_forme: await forme('CP'), prix_vente: 3000,
    });
    expect(para2.body.code_produit).toBe('ANL-PARA-0500-CP-2');

    const amox = await achats.post('/api/produits').send({
      designation: 'Amoxicilline 1 g', dci: 'Amoxicilline', dosage_mg: 1000, id_categorie: await cat('ATB'), id_forme: await forme('GE'),
      sur_ordonnance: true, prix_vente: 6000,
    });
    expect(amox.body.code_produit).toBe('ATB-AMOX-1000-GE');
    ids.amox = amox.body.id_produit;

    const arlu = await achats.post('/api/produits').send({
      designation: 'Artéméther/Luméfantrine', segment_mole: 'ARLU', id_categorie: await cat('PAL'), id_forme: await forme('CP'), prix_vente: 4000,
    });
    expect(arlu.body.code_produit).toBe('PAL-ARLU-0000-CP');

    const insu = await achats.post('/api/produits').send({
      designation: 'Insuline rapide', dci: 'Insuline', id_categorie: await cat('DIA'), id_forme: await forme('IN'),
      temperature_min: 2, temperature_max: 8, prix_vente: 15000, sur_ordonnance: true,
    });
    ids.insuline = insu.body.id_produit;
  });

  it('le code produit reste figé même si la catégorie change (règle 13)', async () => {
    const r = await achats.put(`/api/produits/${ids.para}`).send({ id_categorie: await cat('AIN'), designation: 'Paracétamol 500 mg cp' });
    expect(r.status).toBe(200);
    expect(r.body.code_produit).toBe('ANL-PARA-0500-CP');
    const r2 = await achats.put(`/api/produits/${ids.para}`).send({ code_produit: 'XXX-XXXX-0000-CP' });
    expect(r2.status).toBe(400);
    await expect(pool.query(`UPDATE produit SET code_produit = 'ANL-PARX-0500-CP' WHERE id_produit = $1`, [ids.para])).rejects.toThrow(/figé/);
    await achats.put(`/api/produits/${ids.para}`).send({ id_categorie: await cat('ANL') });
  });

  it('2-3. crée puis valide un bon de commande ACH-AAAA-NNNN', async () => {
    const bc = await achats.post('/api/achats').send({
      id_fournisseur: ids.fournisseur,
      lignes: [
        { id_produit: ids.para, quantite_commandee: 300, prix_achat: 1200 },
        { id_produit: ids.amox, quantite_commandee: 100, prix_achat: 3500, remise: 5000 },
        { id_produit: ids.insuline, quantite_commandee: 20, prix_achat: 9000 },
      ],
    });
    expect(bc.status).toBe(201);
    expect(bc.body.reference_bc).toBe(`ACH-${annee}-0001`);
    expect(bc.body.statut).toBe('BROUILLON');
    expect(bc.body.montant_total).toBe(300 * 1200 + 100 * 3500 - 5000 + 20 * 9000);
    ids.bc = bc.body.id_bc;
    ids.ligneParа = bc.body.lignes[0].id_ligne_bc;
    ids.ligneAmox = bc.body.lignes[1].id_ligne_bc;
    ids.ligneInsu = bc.body.lignes[2].id_ligne_bc;

    const avant = await magasin.post('/api/receptions').send({ id_bc: ids.bc, lignes: [{ id_ligne_bc: ids.ligneParа, quantite_recue: 1, date_peremption: dansJours(300) }] });
    expect(avant.status).toBe(409);

    const v = await achats.post(`/api/achats/${ids.bc}/valider`);
    expect(v.status).toBe(200);
    expect(v.body.statut).toBe('VALIDÉ');
    expect(v.body.validateur).toBe('achats');
  });

  it('4-6. réception partielle multi-lots : lots LOT-AAMM-NNN, stock et mouvements ENTRÉE', async () => {
    const r = await magasin.post('/api/receptions').send({
      id_bc: ids.bc, numero_bl: 'BL-7781',
      lignes: [
        { id_ligne_bc: ids.ligneParа, quantite_recue: 100, date_fabrication: '2025-01-10', date_peremption: dansJours(400), id_emplacement: ids.empA, numero_lot_fabricant: 'TP2501A' },
        { id_ligne_bc: ids.ligneParа, quantite_recue: 50, date_fabrication: '2025-01-20', date_peremption: dansJours(60), id_emplacement: ids.empA },
        { id_ligne_bc: ids.ligneAmox, quantite_recue: 80, quantite_refusee: 5, motif_refus: 'Boîtes abîmées', date_fabrication: '2025-03-02', date_peremption: dansJours(500), id_emplacement: ids.empA },
      ],
    });
    expect(r.status).toBe(201);
    const numeros = r.body.lignes.map((l: any) => l.numero_lot);
    expect(numeros).toEqual(['LOT-2501-001', 'LOT-2501-002', 'LOT-2503-001']);
    ids.lotParaLong = r.body.lignes[0].id_lot;
    ids.lotParaCourt = r.body.lignes[1].id_lot;
    ids.lotAmox = r.body.lignes[2].id_lot;

    const bc = await achats.get(`/api/achats/${ids.bc}`);
    expect(bc.body.statut).toBe('PARTIELLEMENT_REÇU');

    const p = await vendeur.get(`/api/produits/${ids.para}`);
    expect(p.body.stock_utilisable).toBe(150);
    const mv = await pool.query(`SELECT COUNT(*)::int AS n FROM mouvement_stock WHERE type_mouvement = 'ENTRÉE'`);
    expect(mv.rows[0].n).toBe(3);
  });

  it('refuse de dépasser la quantité commandée, un lot périmé et la rupture de chaîne du froid', async () => {
    const trop = await magasin.post('/api/receptions').send({ id_bc: ids.bc, lignes: [{ id_ligne_bc: ids.ligneParа, quantite_recue: 151, date_peremption: dansJours(300) }] });
    expect(trop.status).toBe(422);
    const perime = await magasin.post('/api/receptions').send({ id_bc: ids.bc, lignes: [{ id_ligne_bc: ids.ligneParа, quantite_recue: 1, date_peremption: dansJours(-1) }] });
    expect(perime.status).toBe(422);
    const froid = await magasin.post('/api/receptions').send({ id_bc: ids.bc, lignes: [{ id_ligne_bc: ids.ligneInsu, quantite_recue: 20, date_peremption: dansJours(200), id_emplacement: ids.empA }] });
    expect(froid.status).toBe(422);
    expect(froid.body.erreur).toMatch(/température contrôlée/);
    const count = await pool.query('SELECT COUNT(*)::int AS n FROM reception');
    expect(count.rows[0].n).toBe(1); // les réceptions refusées sont entièrement annulées (transaction)
  });

  it('7-9. vente VEN-AAAA-NNNNN : FEFO multi-lots, sorties, facture', async () => {
    const apercu = await vendeur.get(`/api/ventes/fefo?produit=${ids.para}&quantite=70`);
    expect(apercu.body.affectations.map((a: any) => [a.numero_lot, a.quantite])).toEqual([['LOT-2501-002', 50], ['LOT-2501-001', 20]]);

    const v = await vendeur.post('/api/ventes').send({ lignes: [{ id_produit: ids.para, quantite: 70, remise: 1000 }] });
    expect(v.status).toBe(201);
    expect(v.body.reference_commande).toBe(`VEN-${annee}-00001`);
    expect(v.body.lignes[0].prix_unitaire).toBe(2500);
    expect(v.body.montant_total).toBe(70 * 2500 - 1000);
    ids.vente1 = v.body.id_commande;

    const val = await vendeur.post(`/api/ventes/${ids.vente1}/valider`);
    expect(val.status).toBe(200);
    expect(val.body.statut).toBe('VALIDÉE');
    expect(val.body.lignes[0].lots.map((l: any) => [l.numero_lot, l.quantite])).toEqual([['LOT-2501-002', 50], ['LOT-2501-001', 20]]);
    expect(val.body.facture.numero_facture).toBe(`FAC-${annee}-00001`);
    expect(val.body.facture.montant_ttc).toBe(174000);

    const lotCourt = await pool.query('SELECT quantite_disponible, statut FROM lot WHERE id_lot = $1', [ids.lotParaCourt]);
    expect(lotCourt.rows[0]).toEqual({ quantite_disponible: 0, statut: 'ÉPUISÉ' });
    const sorties = await pool.query(`SELECT COUNT(*)::int AS n FROM mouvement_stock WHERE type_mouvement = 'SORTIE' AND id_commande = $1`, [ids.vente1]);
    expect(sorties.rows[0].n).toBe(2);
  });

  it('10. paiement partiel puis solde par le comptable ; refuse le trop-perçu', async () => {
    const v = await vendeur.get(`/api/ventes/${ids.vente1}`);
    const idf = v.body.facture.id_facture;
    expect((await vendeur.post('/api/paiements').send({ id_facture: idf, montant: 100000, mode: 'ESPÈCES' })).status).toBe(403);
    const p1 = await compta.post('/api/paiements').send({ id_facture: idf, montant: 100000, mode: 'MOBILE_MONEY', reference_externe: 'MP-123' });
    expect(p1.status).toBe(201);
    expect(p1.body.reference_paiement).toBe(`PAY-${annee}-00001`);
    expect((await vendeur.get(`/api/ventes/${ids.vente1}`)).body.statut).toBe('PARTIELLEMENT_PAYÉE');
    const trop = await compta.post('/api/paiements').send({ id_facture: idf, montant: 80000, mode: 'ESPÈCES' });
    expect(trop.status).toBe(422);
    const p2 = await compta.post('/api/paiements').send({ id_facture: idf, montant: 74000, mode: 'ESPÈCES' });
    expect(p2.status).toBe(201);
    const fin = await vendeur.get(`/api/ventes/${ids.vente1}`);
    expect(fin.body.statut).toBe('PAYÉE');
    expect(fin.body.reste_a_payer).toBe(0);
    ids.p2 = p2.body.id_paiement;
  });

  it('10 bis. seul un responsable annule un paiement, avec motif ; la vente redevient partiellement payée', async () => {
    expect((await compta.post(`/api/paiements/${ids.p2}/annuler`).send({ motif: 'Erreur' })).status).toBe(403);
    expect((await vendeur.post(`/api/paiements/${ids.p2}/annuler`).send({ motif: 'Erreur' })).status).toBe(403);
    expect((await resp.post(`/api/paiements/${ids.p2}/annuler`).send({})).status).toBe(400);
    const a = await resp.post(`/api/paiements/${ids.p2}/annuler`).send({ motif: 'Espèces comptées deux fois' });
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ statut: 'ANNULÉ', motif_annulation: 'Espèces comptées deux fois' });
    expect((await resp.post(`/api/paiements/${ids.p2}/annuler`).send({ motif: 'x' })).status).toBe(409);
    const v = await vendeur.get(`/api/ventes/${ids.vente1}`);
    expect(v.body).toMatchObject({ statut: 'PARTIELLEMENT_PAYÉE', reste_a_payer: 74000 });
    // Le comptable ressaisit le bon montant : la vente est de nouveau soldée
    expect((await compta.post('/api/paiements').send({ id_facture: v.body.facture.id_facture, montant: 74000, mode: 'ESPÈCES' })).status).toBe(201);
    expect((await vendeur.get(`/api/ventes/${ids.vente1}`)).body.statut).toBe('PAYÉE');
    const j = await pool.query(`SELECT action FROM journal_audit WHERE entite = 'commande' AND id_entite = $1 AND action LIKE 'PAIEMENT%' ORDER BY id_journal`, [ids.vente1]);
    expect(j.rows.map((x) => x.action)).toEqual(['PAIEMENT_ENREGISTRE', 'PAIEMENT_ENREGISTRE', 'PAIEMENT_ANNULE', 'PAIEMENT_ENREGISTRE']);
  });

  it('10 ter. coûts d’achat, valeur du stock et marges masqués au magasinier et au vendeur', async () => {
    for (const a of [magasin, vendeur]) {
      const d = await a.get('/api/dashboard');
      expect(d.body.kpi.chiffre_affaires).toBe(174000);
      expect(d.body.stock.valeur_stock).toBeUndefined();
      const lots = (await a.get('/api/lots')).body;
      expect(lots.length).toBeGreaterThan(0);
      expect(lots[0].prix_achat_unitaire).toBeUndefined();
      const bc = (await a.get(`/api/achats/${ids.bc}`)).body;
      expect(bc.reference_bc).toBeTruthy();
      expect(bc.montant_total).toBeUndefined();
      expect(bc.lignes[0].prix_achat).toBeUndefined();
      expect(bc.lignes[0].quantite_commandee).toBeGreaterThan(0);
    }
    // Le magasinier garde l'analyse des stocks, sans les coûts
    const an = (await magasin.get('/api/analyse/stock')).body;
    expect(an.synthese.valeur_stock).toBeUndefined();
    expect(an.produits[0].quantite_economique).toBeDefined();
    // Les rôles financiers les voient
    for (const a of [compta, achats, resp]) expect((await a.get('/api/dashboard')).body.stock.valeur_stock).toBeGreaterThan(0);
    expect((await compta.get(`/api/achats/${ids.bc}`)).body.montant_total).toBeGreaterThan(0);
  });

  it('11. tableau de bord', async () => {
    const d = await resp.get('/api/dashboard');
    expect(d.status).toBe(200);
    expect(d.body.kpi.nb_ventes).toBe(1);
    expect(d.body.kpi.chiffre_affaires).toBe(174000);
    expect(d.body.receptions_recentes).toHaveLength(1);
    expect(d.body.stock.valeur_stock).toBe(80 * 1200 + 80 * 3450);
    expect(d.body.produits_sous_seuil.some((p: any) => p.code_produit === 'ATB-AMOX-1000-GE')).toBe(false);
  });

  it('facture PDF et étiquette de lot', async () => {
    const f = await vendeur.get(`/api/ventes/${ids.vente1}/facture.pdf`).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(f.status).toBe(200);
    expect(f.headers['content-type']).toBe('application/pdf');
    expect((f.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    const e = await magasin.get(`/api/lots/${ids.lotParaLong}/etiquette.pdf`);
    expect(e.status).toBe(200);
  });
});

describe('règles de gestion', () => {
  it('produit sur ordonnance : refusé sans ordonnance, accepté avec', async () => {
    const v = await vendeur.post('/api/ventes').send({ lignes: [{ id_produit: ids.amox, quantite: 2 }] });
    const r = await vendeur.post(`/api/ventes/${v.body.id_commande}/valider`);
    expect(r.status).toBe(422);
    expect(r.body.erreur).toMatch(/ordonnance/);
    await vendeur.put(`/api/ventes/${v.body.id_commande}`).send({ reference_ordonnance: 'ORD-55', prescripteur: 'Dr Exemple', lignes: [{ id_produit: ids.amox, quantite: 2 }] });
    const ok = await vendeur.post(`/api/ventes/${v.body.id_commande}/valider`);
    expect(ok.status).toBe(200);
  });

  it('officine agréée (B2B) : pas besoin d’ordonnance', async () => {
    const c = await vendeur.post('/api/clients').send({ type_client: 'B2B', raison_sociale: 'Pharmacie Exemple', numero_agrement: 'AGR-001' });
    expect(c.body.code_client).toBe('CLI-B2B-0001');
    expect(c.body.agrement_verifie).toBe(false); // saisi par le vendeur : à vérifier
    await vendeur.put(`/api/clients/${c.body.id_client}/justificatif`).set('Content-Type', 'application/pdf').send(Buffer.from('%PDF-1.4 agrément'));
    expect((await resp.post(`/api/clients/${c.body.id_client}/agrement`).send({ verifie: true })).status).toBe(200);
    const c2 = await vendeur.post('/api/clients').send({ type_client: 'B2C', nom: 'Client', prenom: 'Fictif' });
    expect(c2.body.code_client).toBe('CLI-B2C-0001');
    const v = await vendeur.post('/api/ventes').send({ id_client: c.body.id_client, lignes: [{ id_produit: ids.amox, quantite: 3 }] });
    expect((await vendeur.post(`/api/ventes/${v.body.id_commande}/valider`)).status).toBe(200);
  });

  it('un lot en quarantaine, bloqué ou rappelé n’est pas vendu (règle 4)', async () => {
    const r = await magasin.post(`/api/lots/${ids.lotAmox}/statut`).send({ statut: 'QUARANTAINE', motif: 'Contrôle qualité' });
    expect(r.status).toBe(200);
    const v = await vendeur.post('/api/ventes').send({ id_client: null, reference_ordonnance: 'ORD-1', prescripteur: 'Dr X', lignes: [{ id_produit: ids.amox, quantite: 1 }] });
    const val = await vendeur.post(`/api/ventes/${v.body.id_commande}/valider`);
    expect(val.status).toBe(409);
    expect(val.body.erreur).toMatch(/insuffisant/);
    await magasin.post(`/api/lots/${ids.lotAmox}/statut`).send({ statut: 'DISPONIBLE', motif: 'Contrôle conforme' });
    expect((await vendeur.post(`/api/ventes/${v.body.id_commande}/valider`)).status).toBe(200);

    await resp.post(`/api/lots/${ids.lotAmox}/statut`).send({ statut: 'RAPPELÉ', motif: 'Rappel fabricant' });
    const remise = await magasin.post(`/api/lots/${ids.lotAmox}/statut`).send({ statut: 'DISPONIBLE', motif: 'x' });
    expect(remise.status).toBe(422);
  });

  it('une vente ne dépasse pas le stock utilisable (règle 5) et rien n’est écrit', async () => {
    const avant = await pool.query('SELECT COUNT(*)::int AS n FROM mouvement_stock');
    const v = await vendeur.post('/api/ventes').send({ lignes: [{ id_produit: ids.para, quantite: 81 }] });
    const r = await vendeur.post(`/api/ventes/${v.body.id_commande}/valider`);
    expect(r.status).toBe(409);
    expect(r.body.details.manques[0]).toMatchObject({ demande: 81, disponible: 80 });
    const apres = await pool.query('SELECT COUNT(*)::int AS n FROM mouvement_stock');
    expect(apres.rows[0].n).toBe(avant.rows[0].n);
  });

  it('un lot dont la date est atteinte n’est jamais prélevé, même s’il est encore DISPONIBLE', async () => {
    const lot = await pool.query(`INSERT INTO lot (numero_lot, id_produit, date_peremption, quantite_initiale, quantite_disponible, statut)
      VALUES ('LOT-2401-900', $1, CURRENT_DATE, 10, 10, 'DISPONIBLE') RETURNING id_lot`, [ids.para]);
    const a = await vendeur.get(`/api/ventes/fefo?produit=${ids.para}&quantite=5`);
    expect(a.body.affectations[0].numero_lot).toBe('LOT-2501-001');
    const { marquerLotsPerimes } = await import('../src/services/stock.js');
    expect(await marquerLotsPerimes(pool)).toBe(1);
    expect((await pool.query('SELECT statut FROM lot WHERE id_lot = $1', [lot.rows[0].id_lot])).rows[0].statut).toBe('PÉRIMÉ');
  });

  it('annuler une vente validée non payée crée des contre-mouvements RETOUR (règle 11)', async () => {
    const v = await vendeur.post('/api/ventes').send({ lignes: [{ id_produit: ids.para, quantite: 10 }] });
    await vendeur.post(`/api/ventes/${v.body.id_commande}/valider`);
    const stockAvant = (await vendeur.get(`/api/produits/${ids.para}`)).body.stock_utilisable;
    const sansMotif = await vendeur.post(`/api/ventes/${v.body.id_commande}/annuler`).send({});
    expect(sansMotif.status).toBe(400);
    const a = await vendeur.post(`/api/ventes/${v.body.id_commande}/annuler`).send({ motif: 'Erreur de saisie' });
    expect(a.status).toBe(200);
    expect(a.body.statut).toBe('ANNULÉE');
    expect(a.body.facture.statut).toBe('ANNULÉE');
    expect((await vendeur.get(`/api/produits/${ids.para}`)).body.stock_utilisable).toBe(stockAvant + 10);
    const retours = await pool.query(`SELECT COUNT(*)::int AS n FROM mouvement_stock WHERE type_mouvement = 'RETOUR' AND id_commande = $1`, [v.body.id_commande]);
    expect(retours.rows[0].n).toBe(1);
    // une vente payée ne s'annule pas
    expect((await vendeur.post(`/api/ventes/${ids.vente1}/annuler`).send({ motif: 'x' })).status).toBe(409);
  });

  it('recherche par code (scan) : lot, produit, vente, facture ; code inconnu = 404', async () => {
    expect((await vendeur.get('/api/recherche/lot-2501-001')).body).toEqual({ type: 'lot', id: ids.lotParaLong });
    expect((await vendeur.get('/api/recherche/ANL-PARA-0500-CP')).body).toEqual({ type: 'produit', id: ids.para });
    expect((await vendeur.get(`/api/recherche/VEN-${annee}-00001`)).body).toEqual({ type: 'vente', id: ids.vente1 });
    expect((await vendeur.get(`/api/recherche/FAC-${annee}-00001`)).body).toEqual({ type: 'vente', id: ids.vente1 });
    expect((await vendeur.get('/api/recherche/INCONNU-1')).status).toBe(404);
  });

  it('les mouvements sont immuables en base', async () => {
    await expect(pool.query('DELETE FROM mouvement_stock')).rejects.toThrow(/historique non modifiable/);
    await expect(pool.query('UPDATE mouvement_stock SET quantite = 1')).rejects.toThrow(/historique non modifiable/);
  });

  it('ajustement, destruction et transfert produisent des mouvements', async () => {
    const plus = await magasin.post(`/api/lots/${ids.lotParaLong}/ajustement`).send({ sens: 1, quantite: 2, motif: 'Inventaire' });
    expect(plus.status).toBe(200);
    expect(plus.body.type_mouvement).toBe('AJUSTEMENT');
    const trop = await magasin.post(`/api/lots/${ids.lotParaLong}/destruction`).send({ quantite: 100000, motif: 'Casse' });
    expect(trop.status).toBe(409);
    const d = await magasin.post(`/api/lots/${ids.lotParaLong}/destruction`).send({ quantite: 2, motif: 'Casse' });
    expect(d.body.type_mouvement).toBe('DESTRUCTION');
    const t = await magasin.post(`/api/lots/${ids.lotParaLong}/transfert`).send({ id_emplacement: ids.empFroid, motif: 'Réorganisation' });
    expect(t.status).toBe(200);
    expect(t.body.sens).toBe(0);
    const trace = await magasin.get(`/api/lots/${ids.lotParaLong}`);
    expect(trace.body.lot.code_emplacement).toBe('FROID-01');
    expect(trace.body.ventes.length).toBeGreaterThan(0);
    expect(trace.body.receptions[0].reference_bc).toBe(`ACH-${annee}-0001`);
  });

  it('réception du solde : bon de commande REÇU ; associer un lot existant', async () => {
    const r = await magasin.post('/api/receptions').send({
      id_bc: ids.bc,
      lignes: [
        { id_ligne_bc: ids.ligneParа, quantite_recue: 150, id_lot: ids.lotParaLong },
        { id_ligne_bc: ids.ligneAmox, quantite_recue: 20, date_peremption: dansJours(500), id_emplacement: ids.empA },
        { id_ligne_bc: ids.ligneInsu, quantite_recue: 20, date_peremption: dansJours(200), id_emplacement: ids.empFroid },
      ],
    });
    expect(r.status).toBe(201);
    expect(r.body.reference_reception).toBe(`REC-${annee}-00002`);
    expect((await achats.get(`/api/achats/${ids.bc}`)).body.statut).toBe('REÇU');
    const mauvaisProduit = await magasin.post('/api/receptions').send({ id_bc: ids.bc, lignes: [{ id_ligne_bc: ids.ligneAmox, quantite_recue: 1, id_lot: ids.lotParaLong }] });
    expect(mauvaisProduit.status).toBe(409); // BC déjà reçu
  });

  it('références générées sans collision en parallèle (règle 12)', async () => {
    const res = await Promise.all(Array.from({ length: 15 }, () => vendeur.post('/api/ventes').send({ lignes: [{ id_produit: ids.para, quantite: 1 }] })));
    const refs = res.map((r) => r.body.reference_commande);
    expect(res.every((r) => r.status === 201)).toBe(true);
    expect(new Set(refs).size).toBe(15);
  });

  it('validations concurrentes : jamais de stock négatif', async () => {
    const stockDispo = (await vendeur.get(`/api/produits/${ids.para}`)).body.stock_utilisable;
    const n = 6;
    const q = Math.ceil(stockDispo / 4);
    const ventesCrees = await Promise.all(Array.from({ length: n }, () => vendeur.post('/api/ventes').send({ lignes: [{ id_produit: ids.para, quantite: q }] })));
    const val = await Promise.all(ventesCrees.map((v) => vendeur.post(`/api/ventes/${v.body.id_commande}/valider`)));
    const ok = val.filter((r) => r.status === 200).length;
    expect(ok).toBe(Math.floor(stockDispo / q));
    const neg = await pool.query('SELECT COUNT(*)::int AS n FROM lot WHERE quantite_disponible < 0');
    expect(neg.rows[0].n).toBe(0);
  });
});
