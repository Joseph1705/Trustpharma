import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, LIBELLES_ROLES, type Role } from '../lib/auth';
import { api } from '../lib/api';
import { cx } from './ui';

const I = ({ d }: { d: string }) => (
  <svg viewBox="0 0 20 20" className="size-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const ICONES = {
  tableau: 'M3 11h5V3H3zM12 17h5V9h-5zM3 17h5v-3H3zM12 6h5V3h-5z',
  produit: 'M7 3h6v3l2 2v9H5V8l2-2zM8 11h4M10 9v4',
  fournisseur: 'M2 15V8l5-3 5 3v7M12 10h3l3 3v2h-6M5 15v-4h4v4M14 17a1.5 1.5 0 1 0 0-.01M5 17a1.5 1.5 0 1 0 0-.01',
  client: 'M10 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 17c.8-3 3.2-5 6-5s5.2 2 6 5',
  achat: 'M4 3h12v14l-2-1.5L12 17l-2-1.5L8 17l-2-1.5L4 17zM7 7h6M7 10h6M7 13h3',
  reception: 'M3 7l7-4 7 4v8l-7 4-7-4zM3 7l7 4 7-4M10 11v8',
  lot: 'M4 5h9l4 5-4 5H4zM8 10h.01',
  mouvement: 'M4 7h11l-3-3M16 13H5l3 3',
  vente: 'M3 4h2l2 9h8l2-6H6.5M8 17h.01M15 17h.01',
  paiement: 'M3 5h14v10H3zM3 8h14M6 12h3',
  utilisateur: 'M7 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM2 16c.6-2.5 2.6-4 5-4s4.4 1.5 5 4M13.5 8.5a2 2 0 1 0 0-4M14 12c2 .3 3.4 1.7 4 4',
  parametre: 'M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M4.3 15.7l1.4-1.4M14.3 5.7l1.4-1.4',
  sortie: 'M8 4H4v12h4M12 6l4 4-4 4M16 10H8',
};

type Lien = { to: string; label: string; icone: keyof typeof ICONES; roles?: Role[] };
const SECTIONS: { titre: string; liens: Lien[] }[] = [
  { titre: 'Pilotage', liens: [{ to: '/', label: 'Tableau de bord', icone: 'tableau' }] },
  {
    titre: 'Approvisionnement',
    liens: [
      { to: '/fournisseurs', label: 'Fournisseurs', icone: 'fournisseur' },
      { to: '/achats', label: 'Bons de commande', icone: 'achat' },
      { to: '/receptions', label: 'Réceptions', icone: 'reception' },
    ],
  },
  {
    titre: 'Stock',
    liens: [
      { to: '/produits', label: 'Produits', icone: 'produit' },
      { to: '/lots', label: 'Lots', icone: 'lot' },
      { to: '/mouvements', label: 'Mouvements', icone: 'mouvement' },
    ],
  },
  {
    titre: 'Ventes',
    liens: [
      { to: '/ventes', label: 'Ventes', icone: 'vente' },
      { to: '/clients', label: 'Clients', icone: 'client' },
      { to: '/paiements', label: 'Paiements', icone: 'paiement' },
    ],
  },
  {
    titre: 'Administration',
    liens: [
      { to: '/admin/utilisateurs', label: 'Utilisateurs', icone: 'utilisateur', roles: ['ADMINISTRATEUR'] },
      { to: '/admin/parametres', label: 'Référentiels et paramètres', icone: 'parametre' },
    ],
  },
];

function Scan() {
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const nav = useNavigate();
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim();
    if (!c) return;
    try {
      const r = await api.get<{ type: string; id: number }>(`/recherche/${encodeURIComponent(c)}`);
      const chemins: Record<string, string> = { lot: '/lots', produit: '/produits', vente: '/ventes', achat: '/achats', client: '/clients', fournisseur: '/fournisseurs', reception: '/receptions' };
      nav(`${chemins[r.type]}/${r.id}`);
      setCode('');
      setMessage(null);
    } catch (err: any) {
      setMessage(err.message);
      setTimeout(() => setMessage(null), 4000);
    }
  };
  return (
    <form onSubmit={go} className="relative w-full max-w-md">
      <svg className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <path d="M3 5V3h2M15 3h2v2M17 15v2h-2M5 17H3v-2M6 6v8M9 6v8M11 6v8M14 6v8" strokeLinecap="round" />
      </svg>
      <input
        value={code}
        onChange={(e) => setCode(e.target.value)}
        className="field h-9 pl-9 font-mono text-[13px] uppercase placeholder:font-sans placeholder:normal-case"
        placeholder="Scanner ou saisir un code : lot, produit, vente…"
        aria-label="Scanner ou saisir un code"
      />
      {message && <div role="alert" className="absolute left-0 top-11 z-20 rounded-md bg-alerte px-3 py-1.5 text-[13px] text-white shadow">{message}</div>}
    </form>
  );
}

export function Layout() {
  const { user, deconnecter, peut } = useAuth();
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  const nav: ReactNode = (
    <nav className="flex flex-col gap-5 px-3 py-4" aria-label="Navigation principale">
      {SECTIONS.map((s) => {
        const liens = s.liens.filter((l) => !l.roles || peut(...l.roles));
        if (!liens.length) return null;
        return (
          <div key={s.titre}>
            <div className="px-2 pb-1.5 text-[11.5px] font-medium text-white/45">{s.titre}</div>
            <ul className="flex flex-col gap-0.5">
              {liens.map((l) => (
                <li key={l.to}>
                  <NavLink
                    to={l.to}
                    end={l.to === '/'}
                    onClick={() => setMenu(false)}
                    className={({ isActive }) => cx(
                      'flex h-8 items-center gap-2.5 rounded-md px-2 text-[13.5px] transition-colors',
                      isActive ? 'bg-white/12 font-medium text-white shadow-[inset_3px_0_0_var(--color-etiquette)]' : 'text-white/75 hover:bg-white/6 hover:text-white',
                    )}
                  >
                    <I d={ICONES[l.icone]} />
                    {l.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr] lg:bg-[linear-gradient(to_right,var(--color-officine-deep)_232px,transparent_232px)]">
      <aside className={cx('fixed inset-y-0 left-0 z-40 w-[232px] flex-col bg-officine-deep lg:sticky lg:top-0 lg:flex lg:h-screen', menu ? 'flex' : 'hidden')}>
        <div className="flex h-14 items-center gap-2.5 border-b border-white/10 px-5">
          <svg viewBox="0 0 32 32" className="size-7" aria-hidden><rect width="32" height="32" rx="7" fill="#F6D04D" /><path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#123A33" /></svg>
          <span className="text-[17px] font-semibold tracking-tight text-white">TrustPharma</span>
        </div>
        <div className="flex-1 overflow-y-auto">{nav}</div>
        <div className="border-t border-white/10 p-3">
          <div className="px-2 text-[13px] font-medium text-white">{[user?.prenom, user?.nom].filter(Boolean).join(' ')}</div>
          <div className="px-2 text-[12px] text-white/55">{user?.roles.map((r) => LIBELLES_ROLES[r]).join(', ')}</div>
          <button onClick={deconnecter} className="mt-2 flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] text-white/70 hover:bg-white/6 hover:text-white">
            <I d={ICONES.sortie} /> Se déconnecter
          </button>
        </div>
      </aside>
      {menu && <div className="fixed inset-0 z-30 bg-officine-deep/40 lg:hidden" onClick={() => setMenu(false)} />}

      <div className="flex min-w-0 flex-col">
        <div className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-paper/90 px-4 backdrop-blur lg:px-8">
          <button className="rounded-md p-1.5 text-ink hover:bg-sunken lg:hidden" onClick={() => setMenu(true)} aria-label="Ouvrir le menu">
            <svg viewBox="0 0 20 20" className="size-5" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M3 5h14M3 10h14M3 15h14" /></svg>
          </button>
          <Scan />
        </div>
        <main key={loc.pathname} className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
