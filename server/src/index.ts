import { createApp } from './app.js';
import { getPool } from './db.js';
import { migrate } from './migrate.js';
import { chargerDemoSiVide } from './seed.js';
import { marquerLotsPerimes } from './services/stock.js';

const port = Number(process.env.PORT ?? 4000);

async function main() {
  await migrate();
  if (process.env.DEMO_AUTO === 'true') await chargerDemoSiVide(getPool());
  const tache = async () => {
    try {
      const n = await marquerLotsPerimes(getPool());
      if (n) console.log(`${n} lot(s) passé(s) au statut PÉRIMÉ`);
    } catch (e) { console.error('Contrôle des péremptions :', e); }
  };
  await tache();
  setInterval(tache, 60 * 60 * 1000).unref();
  createApp().listen(port, () => console.log(`TrustPharma API sur http://localhost:${port}`));
}

main().catch((e) => { console.error(e); process.exit(1); });
