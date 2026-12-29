import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type pg from 'pg';
import type { Agent } from 'supertest';
import { resetDb, creerUtilisateur, agent, agentAnonyme, fin, dansJours } from './helpers.js';

let pool: pg.Pool;
let achats: Agent, magasin: Agent, vendeur: Agent, compta: Agent, resp: Agent;
const ids: Record<string, number> = {};

// Plus petit PNG valide (1×1)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

beforeAll(async () => {
  pool = await resetDb();
  await creerUtilisateur(pool, 'achats', ['RESPONSABLE_ACHATS']);
  await creerUtilisateur(pool, 'magasin', ['MAGASINIER']);
  await creerUtilisateur(pool, 'vendeur', ['VENDEUR']);
  await creerUtilisateur(pool, 'compta', ['COMPTABLE']);
  await creerUtilisateur(pool, 'resp', ['RESPONSABLE']);
  [achats, magasin, vendeur, compta, resp] = await Promise.all(['achats', 'magasin', 'vendeur', 'compta', 'resp'].map(agent));
  const e = await pool.query(`INSERT INTO entrepot (code_entrepot, nom) VALUES ('KIN-01','Central') RETURNING id_entrepot`);
  const a = await pool.query(`INSERT INTO emplacement (id_entrepot, code_emplacement) VALUES ($1,'A-01') RETURNING id_emplacement`, [e.rows[0].id_entrepot]);
  const cat = (await pool.query(`SELECT id_categorie FROM categorie WHERE code_categorie = 'ANL'`)).rows[0].id_categorie;
  const cp = (await pool.query(`SELECT id_forme FROM forme_pharmaceutique WHERE code_forme = 'CP'`)).rows[0].id_forme;
  const mk = (d: any) => achats.post('/api/produits').send({ id_categorie: cat, id_forme: cp, ...d });
  ids.para = (await mk({ designation: 'Paracétamol 500 mg', dci: 'Paracétamol', dosage_mg: 500, prix_vente: 2500 })).body.id_produit;
  ids.ordo = (await mk({ designation: 'Tramadol 50 mg', dci: 'Tramadol', dosage_mg: 50, prix_vente: 4000, sur_ordonnance: true })).body.id_produit;
  ids.stup = (await mk({ designation: 'Morphine 10 mg', dci: 'Morphine', dosage_mg: 10, prix_vente: 9000, classe_reglementaire: 'STUPEFIANT' })).body.id_produit;
  ids.sansPrix = (await mk({ designation: 'Échantillon', dci: 'Echantillon', prix_vente: 0 })).body.id_produit;
  const f = await achats.post('/api/fournisseurs').send({ raison_sociale: 'Pharma Import SARL' });
  const bc = await achats.post('/api/achats').send({ id_fournisseur: f.body.id_fournisseur, lignes: [
    { id_produit: ids.para, quantite_commandee: 50, prix_achat: 1000 },
    { id_produit: ids.ordo, quantite_commandee: 20, prix_achat: 2000 },
    { id_produit: ids.stup, quantite_commandee: 10, prix_achat: 5000 },
  ] });
  await achats.post(`/api/achats/${bc.body.id_bc}/valider`);
  const r = await magasin.post('/api/receptions').send({ id_bc: bc.body.id_bc, lignes: bc.body.lignes.map((l: any) => ({
    id_ligne_bc: l.id_ligne_bc, quantite_recue: l.quantite_commandee, date_peremption: dansJours(400), id_emplacement: a.rows[0].id_emplacement,
  })) });
  expect(r.status).toBe(201);
});
afterAll(fin);

describe('image du produit', () => {
  it('le responsable achats envoie une image ; elle est lue sans session', async () => {
    expect((await vendeur.put(`/api/produits/${ids.para}/image`).set('Content-Type', 'image/png').send(PNG)).status).toBe(403);
    const faux = await achats.put(`/api/produits/${ids.para}/image`).set('Content-Type', 'image/png').send(Buffer.from('<svg onload=alert(1)>'));
    expect(faux.status).toBe(400);
    const ok = await achats.put(`/api/produits/${ids.para}/image`).set('Content-Type', 'image/png').send(PNG);
    expect(ok.status).toBe(200);
    expect(ok.body.image_maj).toBeTruthy();
    const lue = await agentAnonyme().get(`/api/produits/${ids.para}/image`).buffer(true);
    expect(lue.status).toBe(200);
    expect(lue.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(lue.body, PNG)).toBe(0);
    const p = await vendeur.get(`/api/produits/${ids.para}`);
    expect(p.body.image_maj).toBeTruthy();
    expect(p.body.contenu).toBeUndefined();
  });
  it('supprime l’image', async () => {
    await achats.put(`/api/produits/${ids.ordo}/image`).set('Content-Type', 'image/png').send(PNG);
    expect((await achats.delete(`/api/produits/${ids.ordo}/image`)).status).toBe(200);
    expect((await agentAnonyme().get(`/api/produits/${ids.ordo}/image`)).status).toBe(404);
  });
});

describe('boutique en ligne', () => {
  const client = agentAnonyme();
  const pro = agentAnonyme();
  const livraison = { adresse_livraison: '12 av. du Commerce, Gombe', telephone_livraison: '+243 810 000 000' };

  it('catalogue public : produits actifs avec prix, sans coût d’achat', async () => {
    const r = await agentAnonyme().get('/api/boutique/produits');
    expect(r.status).toBe(200);
    const para = r.body.find((p: any) => p.id_produit === ids.para);
    expect(para).toMatchObject({ disponible: true, quantite_max: 50, prix_vente: 2500, reserve_pro: false });
    expect(para.prix_achat_unitaire).toBeUndefined();
    expect(r.body.find((p: any) => p.id_produit === ids.sansPrix)).toBeUndefined();
    expect(r.body.find((p: any) => p.id_produit === ids.stup).reserve_pro).toBe(true);
  });

  it('inscription et connexion d’un client ; e-mail unique', async () => {
    const r = await client.post('/api/boutique/compte/inscription').send({
      type_client: 'B2C', nom: 'Mbuyi', prenom: 'Aline', email: 'Aline@Exemple.cd', mot_de_passe: 'secret-123', telephone: '+243810000001',
    });
    expect(r.status).toBe(201);
    expect(r.body.code_client).toMatch(/^CLI-B2C-\d{4}$/);
    expect(r.body.mot_de_passe_hash).toBeUndefined();
    expect((await agentAnonyme().post('/api/boutique/compte/inscription').send({
      type_client: 'B2C', nom: 'Autre', email: 'aline@exemple.cd', mot_de_passe: 'secret-123', telephone: '+243810000002',
    })).status).toBe(409);
    expect((await agentAnonyme().post('/api/boutique/compte/connexion').send({ email: 'aline@exemple.cd', mot_de_passe: 'faux-mdp' })).status).toBe(401);
    const c = await agentAnonyme().post('/api/boutique/compte/connexion').send({ email: 'ALINE@exemple.cd', mot_de_passe: 'secret-123' });
    expect(c.status).toBe(200);
    expect((await client.get('/api/boutique/compte')).body.email).toBe('aline@exemple.cd');
  });

  it('la session client n’ouvre pas la gestion, et l’inverse', async () => {
    expect((await client.get('/api/ventes')).status).toBe(401);
    expect((await vendeur.get('/api/boutique/commandes')).status).toBe(401);
  });

  it('refuse sans compte, au-delà du stock, et sans ordonnance', async () => {
    expect((await agentAnonyme().post('/api/boutique/commandes').send({ ...livraison, mode_paiement_prevu: 'À_LA_LIVRAISON', lignes: [{ id_produit: ids.para, quantite: 1 }] })).status).toBe(401);
    const trop = await client.post('/api/boutique/commandes').send({ ...livraison, mode_paiement_prevu: 'À_LA_LIVRAISON', lignes: [{ id_produit: ids.para, quantite: 51 }] });
    expect(trop.status).toBe(409);
    const ordo = await client.post('/api/boutique/commandes').send({ ...livraison, mode_paiement_prevu: 'À_LA_LIVRAISON', lignes: [{ id_produit: ids.ordo, quantite: 1 }] });
    expect(ordo.status).toBe(422);
    const stup = await client.post('/api/boutique/commandes').send({ ...livraison, mode_paiement_prevu: 'À_LA_LIVRAISON', reference_ordonnance: 'ORD-1', prescripteur: 'Dr K.', lignes: [{ id_produit: ids.stup, quantite: 1 }] });
    expect(stup.status).toBe(422);
    const n = await pool.query(`SELECT COUNT(*)::int AS n FROM commande WHERE canal = 'EN_LIGNE'`);
    expect(n.rows[0].n).toBe(0);
  });

  it('commande en ligne sans ordonnance : confirmée tout de suite, paiement déclaré confirmé en un clic par le comptable', async () => {
    const r = await client.post('/api/boutique/commandes').send({
      ...livraison, mode_paiement_prevu: 'MOBILE_MONEY', reference_paiement_client: 'MP2612.1234',
      lignes: [{ id_produit: ids.para, quantite: 4 }, { id_produit: ids.para, quantite: 2 }],
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ statut: 'VALIDÉE', canal: 'EN_LIGNE', montant_total: 15000, reference_paiement_client: 'MP2612.1234' });
    expect(r.body.facture.numero_facture).toMatch(/^FAC-/);
    expect(r.body.lignes).toHaveLength(1);
    expect(r.body.vendeur).toBeUndefined();
    ids.cmd = r.body.id_commande;
    const j = await pool.query(`SELECT action FROM journal_audit WHERE entite = 'commande' AND id_entite = $1 ORDER BY id_journal`, [ids.cmd]);
    expect(j.rows.map((x) => x.action)).toContain('COMMANDE_CONFIRMEE_AUTO');

    // Rien à confirmer pour le vendeur ; le client ne peut plus annuler seul
    expect((await vendeur.get('/api/notifications')).body.commandes_en_ligne).toMatchObject({ a_confirmer: 0 });
    expect((await client.post(`/api/boutique/commandes/${ids.cmd}/annuler`)).status).toBe(409);
    const pdf = await client.get(`/api/boutique/commandes/${ids.cmd}/facture.pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');

    // Le comptable voit le paiement déclaré, avec le montant à encaisser
    expect((await vendeur.get('/api/paiements/declares')).status).toBe(403);
    expect((await compta.get('/api/notifications')).body.paiements).toMatchObject({ a_verifier: 1 });
    const decl = (await compta.get('/api/paiements/declares')).body;
    expect(decl).toHaveLength(1);
    expect(decl[0]).toMatchObject({ id_commande: ids.cmd, mode: 'MOBILE_MONEY', reference: 'MP2612.1234', reste: 15000 });
    const paiement = { id_facture: decl[0].id_facture, montant: decl[0].reste, mode: 'MOBILE_MONEY', reference_externe: decl[0].reference };
    expect((await vendeur.post('/api/paiements').send(paiement)).status).toBe(403);
    expect((await compta.post('/api/paiements').send(paiement)).status).toBe(201);
    expect((await compta.get('/api/paiements/declares')).body).toHaveLength(0);
    const vue = await client.get(`/api/boutique/commandes/${ids.cmd}`);
    expect(vue.body).toMatchObject({ statut: 'PAYÉE', reste_a_payer: 0 });
    const p = await agentAnonyme().get(`/api/boutique/produits/${ids.para}`);
    expect(p.body.quantite_max).toBe(44);
  });

  it('commande avec ordonnance : reste à confirmer par un vendeur', async () => {
    const r = await client.post('/api/boutique/commandes').send({
      ...livraison, mode_paiement_prevu: 'À_LA_LIVRAISON', reference_ordonnance: 'ORD-77', prescripteur: 'Dr Kabila', lignes: [{ id_produit: ids.ordo, quantite: 1 }],
    });
    expect(r.status).toBe(201);
    expect(r.body.statut).toBe('BROUILLON');
    const notif = await vendeur.get('/api/notifications');
    expect((await magasin.get('/api/notifications')).body.commandes_en_ligne).toBeNull();
    expect(notif.body.commandes_en_ligne).toMatchObject({ a_confirmer: 1, derniere: { id_commande: r.body.id_commande } });
    expect((await agentAnonyme().get('/api/notifications')).status).toBe(401);
    const val = await vendeur.post(`/api/ventes/${r.body.id_commande}/valider`);
    expect(val.status).toBe(200);
    expect((await vendeur.get('/api/notifications')).body.commandes_en_ligne).toMatchObject({ a_confirmer: 0, derniere: null });
  });

  it('le client annule une commande non confirmée ; le comptable rejette une référence introuvable', async () => {
    const r = await client.post('/api/boutique/commandes').send({ ...livraison, mode_paiement_prevu: 'À_LA_LIVRAISON', reference_ordonnance: 'ORD-78', prescripteur: 'Dr Kabila', lignes: [{ id_produit: ids.ordo, quantite: 1 }] });
    const d = await client.post(`/api/boutique/commandes/${r.body.id_commande}/paiement`).send({ mode: 'VIREMENT', reference: 'VIR-889' });
    expect(d.body).toMatchObject({ mode_paiement_prevu: 'VIREMENT', reference_paiement_client: 'VIR-889' });
    const a = await client.post(`/api/boutique/commandes/${r.body.id_commande}/annuler`);
    expect(a.body.statut).toBe('ANNULÉE');
    expect((await client.get('/api/boutique/commandes')).body).toHaveLength(3);

    // Paiement déclaré faux sur une commande confirmée : rejeté avec motif, la référence est effacée
    const c = await client.post('/api/boutique/commandes').send({ ...livraison, mode_paiement_prevu: 'MOBILE_MONEY', reference_paiement_client: 'FAUX-1', lignes: [{ id_produit: ids.para, quantite: 1 }] });
    expect(c.body.statut).toBe('VALIDÉE');
    expect((await vendeur.post(`/api/paiements/declares/${c.body.id_commande}/rejeter`).send({ motif: 'x' })).status).toBe(403);
    expect((await compta.post(`/api/paiements/declares/${c.body.id_commande}/rejeter`).send({ motif: 'Introuvable sur le relevé' })).status).toBe(200);
    expect((await client.get(`/api/boutique/commandes/${c.body.id_commande}`)).body.reference_paiement_client).toBeNull();
    expect((await compta.get('/api/paiements/declares')).body).toHaveLength(0);
  });

  it('un client ne voit pas les commandes d’un autre', async () => {
    const insc = await pro.post('/api/boutique/compte/inscription').send({
      type_client: 'B2B', raison_sociale: 'Pharmacie du Fleuve', numero_agrement: 'AGR-2024-118', email: 'contact@fleuve.cd', mot_de_passe: 'secret-456', telephone: '+243810000009',
    });
    expect((await pro.get(`/api/boutique/commandes/${ids.cmd}`)).status).toBe(404);
    expect((await pro.get(`/api/boutique/commandes/${ids.cmd}/facture.pdf`)).status).toBe(404);
    ids.pro = insc.body.id_client;
  });

  it('un agrément n’ouvre les stupéfiants qu’après vérification par un responsable, sur justificatif', async () => {
    // Déclaré par le client lui-même : pas encore reconnu
    expect((await pro.get('/api/boutique/compte')).body).toMatchObject({ numero_agrement: 'AGR-2024-118', agrement_verifie: false, professionnel_agree: false });
    const commande = () => pro.post('/api/boutique/commandes').send({ ...livraison, mode_paiement_prevu: 'VIREMENT', lignes: [{ id_produit: ids.stup, quantite: 2 }] });
    expect((await commande()).status).toBe(422);
    expect((await resp.get('/api/notifications')).body.agrements).toEqual({ a_verifier: 1 });
    expect((await vendeur.get('/api/notifications')).body.agrements).toBeNull();

    // Le vendeur ne peut plus reconnaître l'agrément, ni en modifiant la fiche, ni par la route dédiée
    const fiche = (await vendeur.get(`/api/clients/${ids.pro}`)).body;
    const { nom, prenom, raison_sociale, email, telephone, adresse, numero_agrement } = fiche;
    const v = await vendeur.put(`/api/clients/${ids.pro}`).send({ nom, prenom, raison_sociale, email, telephone, adresse, numero_agrement, compte_actif: true, agrement_verifie: true });
    expect(v.status).toBe(200);
    expect(v.body.agrement_verifie).toBe(false);
    expect((await vendeur.post(`/api/clients/${ids.pro}/agrement`).send({ verifie: true })).status).toBe(403);

    // Le responsable exige le justificatif ; le vendeur peut le déposer
    expect((await resp.post(`/api/clients/${ids.pro}/agrement`).send({ verifie: true })).status).toBe(400);
    const pdf = Buffer.from('%PDF-1.4\n%fictif\n');
    expect((await vendeur.put(`/api/clients/${ids.pro}/justificatif`).set('Content-Type', 'application/octet-stream').send(Buffer.from('pas un scan'))).status).toBe(400);
    expect((await vendeur.put(`/api/clients/${ids.pro}/justificatif`).set('Content-Type', 'application/pdf').send(pdf)).status).toBe(200);
    const scan = await resp.get(`/api/clients/${ids.pro}/justificatif`);
    expect(scan.status).toBe(200);
    expect(scan.headers['content-type']).toBe('application/pdf');
    const ok = await resp.post(`/api/clients/${ids.pro}/agrement`).send({ verifie: true });
    expect(ok.status).toBe(200);
    expect(ok.body.agrement_verifie).toBe(true);
    expect((await resp.get(`/api/clients/${ids.pro}`)).body).toMatchObject({ justificatif_type: 'application/pdf', verificateur_agrement: 'resp' });
    const j = await pool.query(`SELECT action FROM journal_audit WHERE entite = 'client' AND id_entite = $1 ORDER BY id_journal`, [ids.pro]);
    expect(j.rows.map((x) => x.action)).toEqual(['INSCRIPTION_BOUTIQUE', 'JUSTIFICATIF_AGREMENT_DEPOSE', 'AGREMENT_VERIFIE']);
    expect((await resp.get('/api/notifications')).body.agrements).toEqual({ a_verifier: 0 });

    // Officine désormais agréée : stupéfiant autorisé sans ordonnance
    expect((await pro.get('/api/boutique/compte')).body.professionnel_agree).toBe(true);
    expect((await commande()).status).toBe(201);
  });

  it('le compte technique de la boutique n’apparaît pas parmi les utilisateurs', async () => {
    await creerUtilisateur(pool, 'admin', ['ADMINISTRATEUR']);
    const admin = await agent('admin');
    const u = await admin.get('/api/utilisateurs');
    expect(u.body.map((x: any) => x.login)).not.toContain('boutique-en-ligne');
  });
});
