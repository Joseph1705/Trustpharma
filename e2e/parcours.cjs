// Prérequis : npm run seed -- --reset, API sur :4000, interface sur :5173. Lancer : node e2e/parcours.cjs
// Parcours réels dans l'interface : réception (magasinier) puis vente + paiement (vendeur).
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -tA postgresql://trustpharma:trustpharma@localhost/trustpharma -c "${q}"`).toString().trim();
const ok = (cond, msg) => { if (!cond) { console.log('ÉCHEC :', msg); process.exitCode = 1; } else console.log('ok :', msg); };

async function connexion(b, login) {
  const ctx = await b.newContext({ locale: 'fr-FR', viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('ERREUR PAGE', String(e)));
  await p.goto('http://localhost:5173/');
  await p.fill('input[autocomplete=username]', login);
  await p.fill('input[type=password]', 'TrustPharma2026!');
  await p.click('button[type=submit]');
  await p.waitForSelector('text=Chiffre d’affaires par jour');
  return p;
}

(async () => {
  const b = await chromium.launch();

  // --- Réception par le magasinier
  const m = await connexion(b, 'magasin');
  const bcv = sql("select id_bc from bon_commande where statut='VALIDÉ' limit 1");
  const lotsAvant = Number(sql('select count(*) from lot'));
  await m.goto('http://localhost:5173/receptions/nouvelle?bc=' + bcv);
  await m.waitForSelector('text=Lot 1');
  const dates = m.locator('main input[type=date]');
  await dates.nth(1).fill('2027-09-30');
  await dates.nth(3).fill('2028-08-31');
  const empl = m.locator('main select').filter({ has: m.locator('option', { hasText: 'FROID-01' }) });
  await empl.first().selectOption({ label: 'FROID-01 · Chambre froide 2-8 °C' });
  await m.click('text=Enregistrer la réception');
  await m.waitForURL(/\/receptions\/\d+$/);
  await m.waitForSelector('text=Lots reçus');
  ok(Number(sql('select count(*) from lot')) === lotsAvant + 2, 'réception UI : 2 lots créés');
  ok(sql(`select statut from bon_commande where id_bc=${bcv}`) === 'REÇU', 'réception UI : bon de commande passé à REÇU');
  // Le vendeur ne voit pas le bouton de réception
  const v = await connexion(b, 'vendeur');
  await v.goto('http://localhost:5173/receptions');
  await v.waitForSelector('text=Réceptions');
  ok(await v.locator('text=Nouvelle réception').count() === 0, 'droits : le vendeur ne peut pas réceptionner');

  // --- Vente FEFO par le vendeur
  const para = sql("select id_produit from produit where code_produit='ANL-PARA-0500-CP'");
  const premierLot = sql(`select numero_lot from v_lot where id_produit=${para} and utilisable order by date_peremption, id_lot limit 1`);
  await v.goto('http://localhost:5173/ventes/nouvelle');
  await v.waitForSelector('text=Récapitulatif');
  await v.waitForLoadState('networkidle');
  await v.locator('main li select').first().selectOption(para);
  await v.locator('main li input[type=number]').first().fill('5');
  await v.waitForSelector(`text=${premierLot}`);
  ok(true, `aperçu FEFO affiche ${premierLot}`);
  await v.click('text=Valider la vente et facturer');
  await v.waitForURL(/\/ventes\/\d+$/);
  await v.waitForSelector('text=Produits et lots prélevés');
  const id = v.url().split('/').pop();
  ok(sql(`select statut from commande where id_commande=${id}`) === 'VALIDÉE', 'vente UI validée');
  ok(sql(`select l.numero_lot from affectation_lot a join lot l using(id_lot) join ligne_commande lc using(id_ligne) where lc.id_commande=${id} limit 1`) === premierLot, 'vente UI : lot FEFO prélevé');
  await v.click('text=Enregistrer un paiement');
  await v.locator('dialog select').selectOption('MOBILE_MONEY');
  await v.locator('dialog input.font-mono').fill('MM-TEST-1');
  await v.locator('dialog').getByRole('button', { name: 'Enregistrer le paiement' }).click();
  await v.waitForSelector('text=Payée');
  ok(sql(`select statut from commande where id_commande=${id}`) === 'PAYÉE', 'paiement UI : vente soldée');
  const r = await v.request.get(`http://localhost:5173/api/ventes/${id}/facture.pdf`);
  ok(r.status() === 200 && (await r.body()).subarray(0, 4).toString() === '%PDF', 'facture PDF téléchargeable');

  // --- Scan d'un code lot
  await v.fill('input[aria-label="Scanner ou saisir un code"]', premierLot.toLowerCase());
  await v.keyboard.press('Enter');
  await v.waitForSelector('text=Fiche de lot');
  ok(true, 'scan du code lot → fiche de lot');
  await b.close();
})();
