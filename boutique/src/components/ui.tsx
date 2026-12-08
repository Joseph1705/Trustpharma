import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { urlImage } from '../lib/api';
import { cx, prix } from '../lib/format';

export const Logo = () => (
  <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden><rect width="32" height="32" rx="8" fill="#F6D04D" /><path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#123A33" /></svg>
);

export function Pastille({ ton = 'neutre', children }: { ton?: 'neutre' | 'info' | 'alerte' | 'vigilance' | 'conforme'; children: ReactNode }) {
  const t = { neutre: 'bg-paper text-muted', info: 'bg-info-soft text-info', alerte: 'bg-alerte-soft text-alerte', vigilance: 'bg-vigilance-soft text-vigilance', conforme: 'bg-conforme-soft text-conforme' }[ton];
  return <span className={cx('inline-flex h-6 items-center rounded-full px-2.5 text-[12.5px] font-medium whitespace-nowrap', t)}>{children}</span>;
}

export function ImageProduit({ produit, className }: { produit: { id_produit: number; image_maj?: string | null; designation: string }; className?: string }) {
  const url = urlImage(produit);
  const ref = useRef<HTMLImageElement>(null);
  const [charge, setCharge] = useState(false);
  // Image déjà en cache : elle peut être chargée avant que React n'écoute « load ».
  useEffect(() => { setCharge(!!ref.current?.complete && !!ref.current.naturalWidth); }, [url]);
  return (
    <div className={cx('grid place-items-center overflow-hidden bg-paper', className)}>
      {url ? <img ref={ref} src={url} alt={produit.designation} loading="lazy" onLoad={() => setCharge(true)} data-charge={charge || undefined} className="img-produit size-full object-contain p-3" /> : (
        <svg viewBox="0 0 48 48" className="w-1/3 text-[#b9c6c2]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden>
          <rect x="14" y="6" width="20" height="8" rx="2" /><path d="M16 14h16v4l3 4v20H13V22l3-4z" /><path d="M20 30h8M24 26v8" strokeLinecap="round" />
        </svg>
      )}
    </div>
  );
}

export function Badges({ p }: { p: { sur_ordonnance: boolean; reserve_pro: boolean; disponible?: boolean; temperature_max?: number | null } }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {p.reserve_pro && <Pastille ton="alerte">Réservé aux professionnels</Pastille>}
      {!p.reserve_pro && p.sur_ordonnance && <Pastille ton="info">Sur ordonnance</Pastille>}
      {p.temperature_max != null && p.temperature_max <= 8 && <Pastille ton="info">Conservation 2–8 °C</Pastille>}
      {p.disponible === false && <Pastille>Rupture de stock</Pastille>}
    </span>
  );
}

export function CarteProduit({ p }: { p: any }) {
  return (
    <Link to={`/produits/${p.id_produit}`} className="carte group flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
      <ImageProduit produit={p} className={cx('aspect-[4/3] border-b border-line', !p.disponible && 'opacity-60')} />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="petit-texte text-[12.5px] text-muted">{[p.forme, p.laboratoire].filter(Boolean).join(' · ')}</div>
        <div className="font-semibold leading-snug tracking-[-0.005em] transition-colors group-hover:text-officine">{p.designation}</div>
        <Badges p={p} />
        <div className="mt-auto pt-2 text-[18px] font-semibold tabular-nums">{prix(p.prix_vente)}</div>
      </div>
    </Link>
  );
}

export const Chargement = () => <div className="py-16 text-center text-muted">Chargement…</div>;
export const Erreur = ({ message }: { message: string }) => (
  <div role="alert" className="rounded-xl border border-alerte/30 bg-alerte-soft px-4 py-3 text-[15px] text-alerte">{message}</div>
);
export function Champ({ label, aide, children, className }: { label: string; aide?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('flex flex-col gap-1.5', className)}>
      <span className="text-[14px] font-medium">{label}</span>
      {children}
      {aide && <span className="text-[13px] text-muted">{aide}</span>}
    </label>
  );
}

export function Quantite({ valeur, max, onChange }: { valeur: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="inline-flex h-11 items-center rounded-full border border-[#c9d4d1]">
      <button type="button" className="appui size-11 rounded-full text-[20px] hover:bg-paper active:bg-officine-soft disabled:opacity-35" aria-label="Diminuer" disabled={valeur <= 1} onClick={() => onChange(valeur - 1)}>−</button>
      <input className="w-12 bg-transparent text-center text-[16px] tabular-nums outline-none" inputMode="numeric" aria-label="Quantité" value={valeur}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 1)} />
      <button type="button" className="appui size-11 rounded-full text-[20px] hover:bg-paper active:bg-officine-soft disabled:opacity-35" aria-label="Augmenter" disabled={valeur >= max} onClick={() => onChange(valeur + 1)}>+</button>
    </div>
  );
}
