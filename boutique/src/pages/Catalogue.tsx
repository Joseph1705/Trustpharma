import { useSearchParams } from 'react-router-dom';
import { useApi, useDebounce } from '../lib/hooks';
import { cx } from '../lib/format';
import { CarteProduit, Chargement, Erreur } from '../components/ui';

export function Catalogue() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const categorie = params.get('categorie') ?? '';
  const dispo = params.get('dispo') === '1';
  const dq = useDebounce(q);
  const qs = new URLSearchParams();
  if (dq) qs.set('q', dq);
  if (categorie) qs.set('categorie', categorie);
  if (dispo) qs.set('disponibles', 'true');
  const { data: produits, erreur } = useApi<any[]>(`/produits?${qs}`);
  const { data: categories } = useApi<any[]>('/categories');
  const maj = (k: string, v: string | null) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };

  return (
    <>
      {!q && !categorie && (
        <section className="relative mb-8 overflow-hidden rounded-3xl bg-officine px-6 py-8 text-white sm:px-10 sm:py-12">
          <div className="relative z-10 max-w-[560px]">
            <h1 className="text-[clamp(28px,4.5vw,44px)] font-semibold leading-[1.08] tracking-tight [text-wrap:balance]">Vos médicaments, livrés depuis l’entrepôt</h1>
            <p className="mt-3 text-[17px] text-white/85">Stock réel, prix grossiste, lots suivis jusqu’à votre porte. Officines agréées : accès à toute la gamme.</p>
          </div>
          <svg viewBox="0 0 200 200" className="absolute right-6 -bottom-10 hidden w-[340px] md:block" aria-hidden>
            <rect x="40" y="70" width="120" height="96" rx="10" fill="#0B4A3D" />
            <rect x="40" y="70" width="120" height="22" rx="10" fill="#123A33" />
            <rect x="58" y="104" width="84" height="38" rx="4" fill="#F6D04D" />
            <path d="M94 110h12v9h9v12h-9v9H94v-9h-9v-12h9z" fill="#123A33" />
            <rect x="70" y="30" width="60" height="34" rx="17" fill="#E1EEE9" transform="rotate(-18 100 47)" />
            <rect x="70" y="30" width="30" height="34" rx="17" fill="#F6D04D" transform="rotate(-18 100 47)" />
          </svg>
        </section>
      )}

      <div className="-mx-4 mb-5 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>*]:shrink-0">
        <button className={cx('appui h-10 rounded-full border px-4 text-[14.5px] font-medium transition-[background-color,border-color,transform]', !categorie ? 'border-officine bg-officine-soft text-officine-deep' : 'border-line hover:bg-paper')} onClick={() => maj('categorie', null)}>Tout</button>
        {categories?.map((c) => (
          <button key={c.id_categorie} onClick={() => maj('categorie', String(c.id_categorie))}
            className={cx('appui h-10 rounded-full border px-4 text-[14.5px] font-medium transition-[background-color,border-color,transform]', String(c.id_categorie) === categorie ? 'border-officine bg-officine-soft text-officine-deep' : 'border-line hover:bg-paper')}>
            {c.libelle} <span className="text-faint">{c.nb_produits}</span>
          </button>
        ))}
        <label className="flex h-10 items-center gap-2 whitespace-nowrap pl-2 text-[14.5px] sm:ml-auto">
          <input type="checkbox" className="size-5 accent-[#0f5c4c]" checked={dispo} onChange={(e) => maj('dispo', e.target.checked ? '1' : null)} /> En stock uniquement
        </label>
      </div>

      {q && <h1 className="mb-4 text-[22px] font-semibold">Résultats pour « {q} »</h1>}
      {erreur && <Erreur message={erreur} />}
      {!produits ? <Chargement /> : produits.length === 0 ? (
        <div className="rounded-2xl bg-paper px-6 py-12 text-center text-muted">Aucun produit ne correspond. Essayez la molécule (DCI) plutôt que le nom commercial.</div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,165px),1fr))] gap-3 sm:gap-4">
          {produits.map((p) => <CarteProduit key={p.id_produit} p={p} />)}
        </div>
      )}
    </>
  );
}
