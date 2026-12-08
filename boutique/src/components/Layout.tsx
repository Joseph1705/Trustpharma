import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useCompte } from '../lib/compte';
import { usePanier } from '../lib/panier';
import { Logo } from './ui';

export function Layout() {
  const { compte } = useCompte();
  const { nb } = usePanier();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { if (loc.pathname === '/') setQ(params.get('q') ?? ''); }, [loc.pathname, params]);
  // Ombre de l'en-tête seulement quand du contenu passe dessous
  const [defile, setDefile] = useState(false);
  useEffect(() => {
    const f = () => setDefile(window.scrollY > 4);
    f();
    addEventListener('scroll', f, { passive: true });
    return () => removeEventListener('scroll', f);
  }, []);
  // Rebond de la pastille uniquement quand le panier grossit
  const nbPrec = useRef(nb);
  const [rebond, setRebond] = useState(0);
  useEffect(() => { if (nb > nbPrec.current) setRebond((r) => r + 1); nbPrec.current = nb; }, [nb]);
  const chercher = (e: React.FormEvent) => { e.preventDefault(); nav(q.trim() ? `/?q=${encodeURIComponent(q.trim())}` : '/'); };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="materiau sticky top-0 z-30" data-defile={defile || undefined}>
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:flex-nowrap">
          <Link to="/" className="flex items-center gap-2.5">
            <Logo />
            <span className="leading-tight"><span className="block text-[17px] font-semibold tracking-tight text-officine-deep">TrustPharma</span><span className="block text-[12px] text-muted">Boutique en ligne</span></span>
          </Link>
          <form onSubmit={chercher} role="search" className="order-last w-full sm:order-none sm:ml-4 sm:flex-1">
            <input className="field !rounded-full !border-transparent bg-[rgba(23,38,42,.06)] transition-colors focus:bg-white" type="search" placeholder="Rechercher un médicament, une molécule, un laboratoire" aria-label="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <nav className="ml-auto flex items-center gap-1 sm:ml-0">
            <NavLink to={compte ? '/compte' : '/connexion'} className="appui flex h-11 items-center gap-2 rounded-full px-3 text-[15px] font-medium hover:bg-[rgba(23,38,42,.06)]">
              <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><circle cx="10" cy="6.5" r="3" /><path d="M4 17c.8-3 3.2-5 6-5s5.2 2 6 5" strokeLinecap="round" /></svg>
              <span className="hidden max-w-[160px] truncate sm:inline">{compte ? compte.libelle : 'Se connecter'}</span>
            </NavLink>
            <NavLink to="/panier" className="appui relative flex h-11 items-center gap-2 rounded-full bg-officine px-4 text-[15px] font-semibold text-white hover:bg-officine-deep">
              <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 4h2l2 9h8l2-6H6.5M8 17h.01M15 17h.01" /></svg>
              Panier
              {nb > 0 && <span key={rebond} className={`${rebond ? 'rebond ' : ''}grid h-6 min-w-6 place-items-center rounded-full bg-etiquette px-1.5 text-[13px] text-officine-deep tabular-nums`} aria-label={`${nb} article(s)`}>{nb}</span>}
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:py-8"><Outlet /></main>
      <footer className="mt-10 bg-officine-deep text-white/80">
        <div className="mx-auto grid max-w-[1200px] gap-6 px-4 py-8 text-[14px] sm:grid-cols-3">
          <div><div className="mb-1 font-semibold text-white">TrustPharma</div>Grossiste pharmaceutique. Prix et disponibilités issus directement de notre stock.</div>
          <div><div className="mb-1 font-semibold text-white">Médicaments sur ordonnance</div>La référence de l’ordonnance est demandée à la commande ; l’original est contrôlé à la livraison.</div>
          <div><div className="mb-1 font-semibold text-white">Paiement</div>À la livraison, par Mobile Money ou par virement. Chaque commande confirmée reçoit sa facture.</div>
        </div>
      </footer>
    </div>
  );
}
