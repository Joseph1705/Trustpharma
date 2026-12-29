import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type pg from 'pg';
import type { Agent } from 'supertest';
import { resetDb, creerUtilisateur, agent, agentAnonyme, fin, dansJours } from './helpers.js';

let pool: pg.Pool;
let achats: Agent, magasin: Agent, vendeur: Agent, responsable: Agent, livreur: Agent, livreur2: Agent, compta: Agent;
const client = agentAnonyme();
const autre = agentAnonyme();
const ids: Record<string, number> = {};
let idLigne = 0;

beforeAll(async () => {
  pool = await resetDb();
  await creerUtilisateur(pool, 'achats', ['RESPONSABLE_ACHATS']);
  await creerUtilisateur(pool, 'magasin', ['MAGASINIER']);
  await creerUtilisateur(pool, 'vendeur', ['VENDEUR']);
  await creerUtilisateur(pool, 'resp', ['RESPONSABLE']);
  ids.livreur = await creerUtilisateur(pool, 'livreur', ['LIVREUR']);
  ids.livreur2 = await creerUtilisateur(pool, 'livreur2', ['LIVREUR']);
  await creerUtilisateur(pool, 'compta', ['COMPTABLE']);
  [achats, magasin, vendeur, responsable, livreur, livreur2, compta] = await Promise.all(['achats', 'magasin', 'vendeur', 'resp', 'livreur', 'livreur2', 'compta'].map(agent));
  const e = await pool.query(`INSERT INTO entrepot (code_entrepot, nom) VALUES ('KIN-01','Central') RETURNING id_entrepot`);
  const a = await pool.query(`INSERT INTO emplacement (id_entrepot, code_emplacement) VALUES ($1,'A-01') RETURNING id_emplacement`, [e.rows[0].id_entrepot]);
  const cat = (await pool.query(`SELECT id_categorie FROM categorie WHERE code_categorie = 'ANL'`)).rows[0].id_categorie;
  const cp = (await pool.query(`SELECT id_forme FROM forme_pharmaceutique WHERE code_forme = 'CP'`)).rows[0].id_forme;
  const mk = (d: any) => achats.post('/api/produits').send({ id_categorie: cat, id_forme: cp, ...d });
  ids.para = (await mk({ designation: 'Paracétamol 500 mg', dci: 'Paracétamol', dosage_mg: 500, prix_vente: 2500 })).body.id_produit;
  ids.ibu = (await mk({ designation: 'Ibuprofène 400 mg', dci: 'Ibuprofène', dosage_mg: 400, prix_vente: 3000 })).body.id_produit;
  const f = await achats.post('/api/fournisseurs').send({ raison_sociale: 'Pharma Import SARL' });
  const bc = await achats.post('/api/achats').send({ id_fournisseur: f.body.id_fournisseur, lignes: [
    { id_produit: ids.para, quantite_commandee: 100, prix_achat: 1000 },
    { id_produit: ids.ibu, quantite_commandee: 10, prix_achat: 1500 },
  ] });
  await achats.post(`/api/achats/${bc.body.id_bc}/valider`);
  await magasin.post('/api/receptions').send({ id_bc: bc.body.id_bc, lignes: bc.body.lignes.map((l: any) => ({
    id_ligne_bc: l.id_ligne_bc, quantite_recue: l.quantite_commandee, date_peremption: dansJours(400), id_emplacement: a.rows[0].id_emplacement,
  })) });
  await client.post('/api/boutique/compte/inscription').send({
    type_client: 'B2C', nom: 'Kabila', prenom: 'Rose', email: 'rose@exemple.cd', mot_de_passe: 'secret-123', telephone: '+243810000009',
  });
  await autre.post('/api/boutique/compte/inscription').send({
    type_client: 'B2C', nom: 'Autre', email: 'autre@exemple.cd', mot_de_passe: 'secret-123', telephone: '+243810000010',
  });
  const cmd = await client.post('/api/boutique/commandes').send({
    adresse_livraison: '5 av. Kasa-Vubu, Kinshasa', telephone_livraison: '+243810000009', mode_paiement_prevu: 'À_LA_LIVRAISON',
    lignes: [{ id_produit: ids.para, quantite: 10 }],
  });
  ids.cmd = cmd.body.id_commande;
  idLigne = cmd.body.lignes[0].id_ligne;
});
afterAll(fin);

describe('suivi des livraisons', () => {
  it('une livraison ne se crée qu’après validation de la vente', async () => {
    // Une vente en brouillon ne se livre pas
    const brouillon = await vendeur.post('/api/ventes').send({ lignes: [{ id_produit: ids.para, quantite: 1 }] });
    expect(brouillon.body.statut).toBe('BROUILLON');
    expect((await magasin.post(`/api/ventes/${brouillon.body.id_commande}/livraison`).send({})).status).toBe(409);
    // La commande en ligne sans ordonnance est confirmée dès sa création
    expect((await vendeur.get(`/api/ventes/${ids.cmd}`)).body.statut).toBe('VALIDÉE');
    // Le magasinier est prévenu : la vente apparaît dans sa file « à préparer »
    expect((await magasin.get('/api/livraisons/a-preparer')).body.map((v: any) => v.id_commande)).toEqual([ids.cmd]);
    expect((await livreur.get('/api/livraisons/a-preparer')).status).toBe(403);
    expect((await magasin.get('/api/notifications')).body.taches).toEqual([
      { cle: 'livraisons_a_preparer', lien: '/livraisons', n: 1, libelle: '1 colis à préparer' }]);
    expect((await vendeur.get('/api/notifications')).body.taches.map((t: any) => t.cle)).not.toContain('livraisons_a_preparer');
    // Le magasinier prépare : ni le vendeur, ni les achats, ni le livreur ne créent la livraison
    for (const a of [achats, vendeur, livreur]) expect((await a.post(`/api/ventes/${ids.cmd}/livraison`).send({})).status).toBe(403);
    const r = await magasin.post(`/api/ventes/${ids.cmd}/livraison`).send({});
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ statut: 'EN_PRÉPARATION', adresse: '5 av. Kasa-Vubu, Kinshasa' });
    expect(r.body.reference).toMatch(/^LIV-\d{4}-\d{5}$/);
    expect(r.body.code_confirmation).toMatch(/^\d{6}$/);
    expect((await magasin.post(`/api/ventes/${ids.cmd}/livraison`).send({})).status).toBe(409);
  });

  it('le magasinier confie le colis à un compte livreur ; seul ce livreur confirme avec le code du client', async () => {
    const vu = await client.get(`/api/boutique/commandes/${ids.cmd}`);
    expect(vu.body.livraison.statut).toBe('EN_PRÉPARATION');
    const code = vu.body.livraison.code_confirmation as string;
    expect(code).toMatch(/^\d{6}$/);
    const statut = (a: Agent, d: any) => a.post(`/api/ventes/${ids.cmd}/livraison/statut`).send(d);
    // Pas de saut d'étape
    expect((await statut(livreur, { statut: 'LIVRÉE', code, receptionnaire: 'Rose' })).status).toBe(403);
    expect((await statut(magasin, { statut: 'LIVRÉE', code, receptionnaire: 'Rose' })).status).toBe(409);
    // Expédition : magasinier seulement, vers un vrai compte livreur
    expect((await statut(livreur, { statut: 'EXPÉDIÉE', id_livreur: ids.livreur })).status).toBe(403);
    expect((await statut(vendeur, { statut: 'EXPÉDIÉE', id_livreur: ids.livreur })).status).toBe(403);
    expect((await statut(magasin, { statut: 'EXPÉDIÉE' })).status).toBe(422);
    const idVendeur = (await pool.query(`SELECT id_utilisateur FROM utilisateur WHERE login = 'vendeur'`)).rows[0].id_utilisateur;
    expect((await statut(magasin, { statut: 'EXPÉDIÉE', id_livreur: idVendeur })).status).toBe(422);
    expect((await magasin.get('/api/livreurs')).body.map((u: any) => u.login)).toEqual(expect.arrayContaining(['livreur', 'livreur2']));
    expect((await magasin.get('/api/notifications')).body.taches[0]).toMatchObject({ n: 1, libelle: '1 à remettre à un livreur' });
    expect((await statut(magasin, { statut: 'EXPÉDIÉE', id_livreur: ids.livreur })).status).toBe(200);
    expect((await magasin.get('/api/notifications')).body.taches).toEqual([]);
    expect((await livreur.get('/api/notifications')).body.taches).toEqual([{ cle: 'livraisons_confiees', lien: '/livraisons', n: 1, libelle: '1 colis à livrer' }]);
    expect((await livreur2.get('/api/notifications')).body.taches).toEqual([]);

    // Le livreur ne voit que ses livraisons, et rien d'autre du logiciel
    expect((await livreur.get('/api/livraisons')).body.map((l: any) => l.id_commande)).toEqual([ids.cmd]);
    expect((await livreur2.get('/api/livraisons')).body).toEqual([]);
    for (const url of ['/api/ventes', `/api/ventes/${ids.cmd}`, '/api/produits', '/api/clients', '/api/dashboard', '/api/lots'])
      expect((await livreur.get(url)).status).toBe(403);

    // Le magasinier, un autre livreur ou le vendeur ne peuvent pas confirmer à sa place
    for (const a of [magasin, livreur2, vendeur]) expect((await statut(a, { statut: 'LIVRÉE', code, receptionnaire: 'Rose' })).status).toBe(403);
    expect((await statut(livreur, { statut: 'ÉCHEC' })).status).toBe(422);
    const echec = await statut(livreur, { statut: 'ÉCHEC', commentaire: 'Client absent' });
    expect(echec.status).toBe(200);
    expect(echec.body.code_confirmation).toBeNull(); // le livreur n'apprend jamais le code par l'application
    // Nouvelle tentative : le magasinier peut confier le colis à un autre livreur
    expect((await statut(magasin, { statut: 'EXPÉDIÉE', id_livreur: ids.livreur2 })).status).toBe(200);
    expect((await statut(livreur, { statut: 'LIVRÉE', code, receptionnaire: 'Rose' })).status).toBe(403);
    const faux = code === '000000' ? '111111' : '000000';
    expect((await statut(livreur2, { statut: 'LIVRÉE', code: faux, receptionnaire: 'Rose' })).status).toBe(422);
    // Paiement à la livraison : le livreur doit déclarer ce qu'il a encaissé, sans dépasser le dû (10 × 2 500)
    expect((await livreur2.get('/api/livraisons')).body[0]).toMatchObject({ mode_paiement_prevu: 'À_LA_LIVRAISON', reste_a_payer: 25000 });
    expect((await statut(livreur2, { statut: 'LIVRÉE', code, receptionnaire: 'Rose K.' })).status).toBe(422);
    expect((await statut(livreur2, { statut: 'LIVRÉE', code, receptionnaire: 'Rose K.', montant_encaisse: 30000, mode_encaissement: 'ESPÈCES' })).status).toBe(422);
    const ok = await statut(livreur2, { statut: 'LIVRÉE', code, receptionnaire: 'Rose K.', montant_encaisse: 25000, mode_encaissement: 'ESPÈCES' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ montant_encaisse: 25000, mode_encaissement: 'ESPÈCES', id_paiement_remise: null });
    expect(ok.body.evenements.map((e: any) => e.statut)).toEqual(['EN_PRÉPARATION', 'EXPÉDIÉE', 'ÉCHEC', 'EXPÉDIÉE', 'LIVRÉE']);
    expect(ok.body).toMatchObject({ livreur: 'livreur2', id_livreur: ids.livreur2 });
    const fini = await client.get(`/api/boutique/commandes/${ids.cmd}`);
    expect(fini.body.livraison).toMatchObject({ statut: 'LIVRÉE', receptionnaire: 'Rose K.', code_confirmation: null });
    expect((await client.get('/api/boutique/commandes')).body[0].statut_livraison).toBe('LIVRÉE');
  });
});

describe('réclamations et retours', () => {
  it('le client ouvre une réclamation sur sa commande, dans la limite des quantités', async () => {
    const url = `/api/boutique/commandes/${ids.cmd}/reclamations`;
    expect((await autre.post(url).send({ motif: 'PRODUIT_ENDOMMAGÉ', description: 'x', lignes: [{ id_ligne: idLigne, quantite: 1 }] })).status).toBe(404);
    expect((await client.post(url).send({ motif: 'AUTRE', description: 'x', lignes: [{ id_ligne: idLigne, quantite: 1 }] })).status).toBe(400);
    expect((await client.post(url).send({ motif: 'PRODUIT_ENDOMMAGÉ', description: 'Boîtes écrasées', lignes: [{ id_ligne: idLigne, quantite: 11 }] })).status).toBe(422);
    const r = await client.post(url).send({ motif: 'PRODUIT_ENDOMMAGÉ', description: 'Trois boîtes écrasées', lignes: [{ id_ligne: idLigne, quantite: 3 }] });
    expect(r.status).toBe(201);
    expect(r.body.reference).toMatch(/^RCL-\d{4}-\d{4}$/);
    expect(r.body.statut).toBe('OUVERTE');
    ids.rcl = r.body.id_reclamation;
    // 3 déjà réclamées : il en reste 7
    expect((await client.post(url).send({ motif: 'ERREUR_PRÉPARATION', description: 'y', lignes: [{ id_ligne: idLigne, quantite: 8 }] })).status).toBe(422);
  });

  it('seul un responsable décide ; l’acceptation crée un avoir et ne remet rien en vente', async () => {
    const stockAvant = (await pool.query('SELECT SUM(quantite_disponible)::int AS q FROM lot WHERE id_produit = $1', [ids.para])).rows[0].q;
    expect((await vendeur.post(`/api/reclamations/${ids.rcl}/traiter`).send({ decision: 'ACCEPTÉE', reponse: 'ok' })).status).toBe(403);
    const r = await responsable.post(`/api/reclamations/${ids.rcl}/traiter`).send({ decision: 'ACCEPTÉE', reponse: 'Avoir émis, boîtes mises en quarantaine' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ statut: 'ACCEPTÉE', montant_avoir: 7500 });
    expect(r.body.reference_avoir).toMatch(/^AVR-\d{4}-\d{5}$/);
    expect(r.body.lignes[0].lots).toHaveLength(1);
    expect((await responsable.post(`/api/reclamations/${ids.rcl}/traiter`).send({ decision: 'REFUSÉE', reponse: 'non' })).status).toBe(409);
    const stockApres = (await pool.query('SELECT SUM(quantite_disponible)::int AS q FROM lot WHERE id_produit = $1', [ids.para])).rows[0].q;
    expect(stockApres).toBe(stockAvant);
    const mes = await client.get('/api/boutique/reclamations');
    expect(mes.body[0]).toMatchObject({ statut: 'ACCEPTÉE', montant_avoir: 7500 });
    const j = await pool.query(`SELECT action FROM journal_audit WHERE entite = 'reclamation' ORDER BY id_journal`);
    expect(j.rows.map((x) => x.action)).toEqual(['RECLAMATION_OUVERTE', 'RECLAMATION_ACCEPTEE']);
  });
});

describe('analyse des stocks', () => {
  it('calcule ABC, rotation, couverture et quantité économique à partir des ventes', async () => {
    expect((await vendeur.get('/api/analyse/stock')).status).toBe(403);
    const r = await responsable.get('/api/analyse/stock');
    expect(r.status).toBe(200);
    const para = r.body.produits.find((p: any) => p.id_produit === ids.para);
    expect(para).toMatchObject({ qte_vendue: 10, ca: 25000, cout_ventes: 10000, stock_disponible: 90, classe: 'A' });
    // Wilson : √(2 × 10 × 10 000 ÷ (0,2 × 1 000)) = √1 000 ≈ 32
    expect(para.quantite_economique).toBe(32);
    expect(para.rotation).toBeCloseTo(10000 / 90000, 5);
    const ibu = r.body.produits.find((p: any) => p.id_produit === ids.ibu);
    expect(ibu).toMatchObject({ qte_vendue: 0, classe: 'C', situation: 'SANS_VENTE' });
    expect(r.body.synthese).toMatchObject({ ca: 25000, marge: 15000 });
  });

  it('le comptable confirme l’argent remis par le livreur ; un écart est tracé', async () => {
    for (const a of [livreur2, vendeur, magasin]) expect((await a.get('/api/encaissements-livreurs')).status).toBe(403);
    expect((await compta.get('/api/notifications')).body.paiements).toMatchObject({ a_remettre: 1 });
    expect((await compta.get('/api/notifications')).body.taches).toEqual([
      { cle: 'paiements', lien: '/paiements', n: 1, libelle: '1 encaissement(s) à recevoir des livreurs' }]);
    const liste = (await compta.get('/api/encaissements-livreurs')).body;
    expect(liste).toHaveLength(1);
    expect(liste[0]).toMatchObject({ id_commande: ids.cmd, livreur: 'livreur2', montant_encaisse: 25000, mode_encaissement: 'ESPÈCES' });
    // Le vendeur ne peut pas confirmer ; le comptable reçoit 24 000 au lieu de 25 000
    expect((await vendeur.post(`/api/encaissements-livreurs/${liste[0].id_livraison}/confirmer`).send({})).status).toBe(403);
    const p = await compta.post(`/api/encaissements-livreurs/${liste[0].id_livraison}/confirmer`).send({ montant: 24000 });
    expect(p.status).toBe(201);
    expect(p.body).toMatchObject({ montant: 24000, mode: 'ESPÈCES' });
    expect((await compta.post(`/api/encaissements-livreurs/${liste[0].id_livraison}/confirmer`).send({})).status).toBe(409);
    expect((await compta.get('/api/encaissements-livreurs')).body).toHaveLength(0);
    expect((await client.get(`/api/boutique/commandes/${ids.cmd}`)).body).toMatchObject({ statut: 'PARTIELLEMENT_PAYÉE', reste_a_payer: 1000 });
    const j = await pool.query(`SELECT details FROM journal_audit WHERE action = 'ECART_REMISE_LIVREUR' AND id_entite = $1`, [ids.cmd]);
    expect(j.rows[0].details).toMatchObject({ declare: 25000, recu: 24000, livreur: 'livreur2' });
  });
});
