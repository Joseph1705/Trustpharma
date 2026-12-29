import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, LIBELLES_ROLES, type Role } from '../lib/auth';
import { api } from '../lib/api';
import { cx, useToast } from './ui';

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
  boutique: 'M3 8l1.5-4h11L17 8M3 8v9h14V8M3 8h14M8 17v-5h4v5',
  enLigne: 'M3 8l1.5-4h11L17 8M3 8v9h14V8M3 8h14M8 17v-5h4v5',
  livraison: 'M2 5h10v9H2zM12 8h3l3 3v3h-6M5 16.5a1.5 1.5 0 1 0 0-.01M14 16.5a1.5 1.5 0 1 0 0-.01',
  reclamation: 'M4 4h12v9H9l-4 3v-3H4zM10 6.5v3M10 11.5h.01',
  analyse: 'M3 17h14M5 14V9M9 14V5M13 14v-3M17 14V7',
};

const URL_A_CONFIRMER = '/ventes?canal=EN_LIGNE&statut=BROUILLON';

/**
 * Commandes de la boutique en ligne à confirmer : interrogé toutes les 30 s et au retour sur l'onglet.
 * Une notification apparaît quand le nombre augmente ; le titre de l'onglet porte le compteur.
 */
function useCommandesEnLigne() {
  const [nb, setNb] = useState(0);
  const [agrements, setAgrements] = useState(0);
  const [paiements, setPaiements] = useState(0);
  const precedent = useRef<number | null>(null);
  const notifier = useToast();
  useEffect(() => {
    let vivant = true;
    const verifier = async () => {
      try {
        const r = await api.get<{
          commandes_en_ligne: { a_confirmer: number; derniere: { reference_commande: string; client: string } | null } | null;
          agrements: { a_verifier: number } | null;
          paiements?: { a_verifier: number; a_remettre?: number } | null;
        }>('/notifications');
        if (!vivant) return;
        setAgrements(r.agrements?.a_verifier ?? 0);
        setPaiements((r.paiements?.a_verifier ?? 0) + (r.paiements?.a_remettre ?? 0));
        // Pastille réservée à ceux qui confirment les commandes en ligne (vendeur, responsable)
        if (!r.commandes_en_ligne) return;
        const { a_confirmer, derniere } = r.commandes_en_ligne;
        if (precedent.current != null && a_confirmer > precedent.current && derniere) {
          const n = a_confirmer - precedent.current;
          notifier(n > 1 ? `${n} nouvelles commandes en ligne à confirmer` : `Nouvelle commande en ligne : ${derniere.reference_commande} (${derniere.client})`, 'nouveau', URL_A_CONFIRMER);
        }
        precedent.current = a_confirmer;
        setNb(a_confirmer);
      } catch { /* hors ligne ou session expirée : on réessaiera */ }
    };
    verifier();
    const t = setInterval(verifier, 30_000);
    const auRetour = () => { if (document.visibilityState === 'visible') verifier(); };
    document.addEventListener('visibilitychange', auRetour);
    return () => { vivant = false; clearInterval(t); document.removeEventListener('visibilitychange', auRetour); };
  }, []);
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, '');
    document.title = nb > 0 ? `(${nb}) ${base}` : base;
  }, [nb]);
  return { aConfirmer: nb, agrements, paiements };
}

/** Pastille jaune de comptage, comme l'étiquette de lot. */
const Compteur = ({ n, className, label }: { n: number; className?: string; label?: string }) => (
  <span key={n} className={cx('rebond grid h-5 min-w-5 place-items-center rounded-full bg-etiquette px-1.5 text-[11.5px] font-semibold tabular-nums text-etiquette-ink', className)} aria-label={label ?? `${n} à confirmer`}>{n}</span>
);

type Lien = { to: string; label: string; icone: keyof typeof ICONES; roles?: Role[] };
/** Un livreur sans autre rôle ne voit que ses tournées. */
const SECTIONS_LIVREUR: { titre: string; liens: Lien[] }[] = [
  { titre: 'Livraisons', liens: [{ to: '/livraisons', label: 'Mes livraisons', icone: 'livraison' }] },
];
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
      { to: '/analyse', label: 'Analyse des stocks', icone: 'analyse', roles: ['RESPONSABLE', 'RESPONSABLE_ACHATS', 'MAGASINIER'] },
    ],
  },
  {
    titre: 'Ventes',
    liens: [
      { to: '/ventes', label: 'Ventes', icone: 'vente' },
      { to: URL_A_CONFIRMER, label: 'Commandes en ligne', icone: 'enLigne', roles: ['VENDEUR', 'RESPONSABLE'] },
      { to: '/livraisons', label: 'Livraisons', icone: 'livraison' },
      { to: '/reclamations', label: 'Réclamations', icone: 'reclamation' },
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

/** Projection de l'élan (formule d'Apple) : où le geste s'arrêterait s'il continuait en décélérant. */
const projeter = (vitesse: number, deceleration = 0.998) => ((vitesse / 1000) * deceleration) / (1 - deceleration);
/** Résistance progressive au-delà d'une limite, au lieu d'un arrêt net. */
const elastique = (depassement: number, dimension: number, c = 0.55) => (depassement * dimension * c) / (dimension + c * Math.abs(depassement));

/**
 * Tiroir de navigation sur mobile : il suit le doigt 1:1, résiste s'il est tiré vers la droite,
 * et se ferme si l'élan le porte au-delà de la moitié de sa largeur.
 */
function useGlisserPourFermer(ouvert: boolean, fermer: () => void) {
  const tiroir = useRef<HTMLElement>(null);
  const voile = useRef<HTMLDivElement>(null);
  const g = useRef<{ x0: number; y0: number; id: number; actif: boolean; histo: [number, number][]; abandon: boolean } | null>(null);
  const aGlisse = useRef(false);

  const appliquer = (dx: number | null) => {
    const el = tiroir.current, v = voile.current;
    if (!el) return;
    if (dx == null) {
      el.style.transition = ''; el.style.transform = '';
      if (v) { v.style.transition = ''; v.style.opacity = ''; }
      return;
    }
    const w = el.offsetWidth;
    const x = dx < 0 ? dx : elastique(dx, w);
    el.style.transition = 'none';
    el.style.transform = `translateX(${x}px)`;
    if (v) { v.style.transition = 'none'; v.style.opacity = String(Math.max(0, Math.min(1, 1 + dx / w))); }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!ouvert || e.pointerType === 'mouse' || window.matchMedia('(min-width: 1024px)').matches) return;
    g.current = { x0: e.clientX, y0: e.clientY, id: e.pointerId, actif: false, histo: [[e.clientX, e.timeStamp]], abandon: false };
    aGlisse.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = g.current;
    if (!s || s.abandon || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
    if (!s.actif) {
      if (Math.hypot(dx, dy) < 10) return; // hystérésis : on attend une intention claire
      if (Math.abs(dy) > Math.abs(dx)) { s.abandon = true; return; } // geste vertical : c'est un défilement
      s.actif = true; aGlisse.current = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    s.histo.push([e.clientX, e.timeStamp]);
    if (s.histo.length > 6) s.histo.shift();
    appliquer(dx);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = g.current;
    g.current = null;
    if (!s || !s.actif) return;
    const el = tiroir.current!;
    const dx = e.clientX - s.x0;
    const [xa, ta] = s.histo[0], [xb, tb] = s.histo[s.histo.length - 1];
    // px/s ; un doigt resté immobile avant de se lever n'a plus d'élan
    const vitesse = tb > ta && e.timeStamp - tb < 80 ? ((xb - xa) / (tb - ta)) * 1000 : 0;
    const fin = dx + projeter(vitesse);
    appliquer(null); // la transition CSS repart de la position affichée
    if (fin < -el.offsetWidth / 2) fermer();
  };
  // Après un glissement, le relâchement ne doit pas ouvrir le lien sous le doigt.
  const onClickCapture = (e: React.MouseEvent) => { if (aGlisse.current) { e.preventDefault(); e.stopPropagation(); aGlisse.current = false; } };

  useEffect(() => { if (!ouvert) appliquer(null); }, [ouvert]);
  return { tiroir, voile, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onClickCapture } };
}

export function Layout() {
  const { user, deconnecter, peut, livreurSeul } = useAuth();
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  const { tiroir, voile, handlers } = useGlisserPourFermer(menu, () => setMenu(false));
  const { aConfirmer, agrements, paiements } = useCommandesEnLigne();
  const filtreEnLigne = new URLSearchParams(loc.search).get('canal') === 'EN_LIGNE';
  // Échap ferme le menu mobile
  useEffect(() => {
    if (!menu) return;
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [menu]);
  // Trait sous la barre du haut seulement quand du contenu passe dessous
  const [defile, setDefile] = useState(false);
  useEffect(() => {
    const f = () => setDefile(window.scrollY > 4);
    f();
    addEventListener('scroll', f, { passive: true });
    return () => removeEventListener('scroll', f);
  }, []);
  const nav: ReactNode = (
    <nav className="flex flex-col gap-5 px-3 py-4" aria-label="Navigation principale">
      {(livreurSeul ? SECTIONS_LIVREUR : SECTIONS).map((s) => {
        const liens = s.liens.filter((l) => !l.roles || peut(...l.roles));
        if (!liens.length) return null;
        return (
          <div key={s.titre}>
            <div className="petit-texte px-2 pb-1.5 text-[11.5px] font-medium text-white/45">{s.titre}</div>
            <ul className="flex flex-col gap-0.5">
              {liens.map((l) => (
                <li key={l.to}>
                  <NavLink
                    to={l.to}
                    end={l.to === '/'}
                    onClick={() => setMenu(false)}
                    className={({ isActive }) => cx(
                      'appui flex h-8 items-center gap-2.5 rounded-md px-2 text-[13.5px]',
                      // Les deux entrées pointent sur /ventes : c'est le filtre « en ligne » qui les départage
                      (l.to === URL_A_CONFIRMER ? isActive && filtreEnLigne : l.to === '/ventes' ? isActive && !filtreEnLigne : isActive) ? 'bg-white/12 font-medium text-white shadow-[inset_3px_0_0_var(--color-etiquette)]' : 'text-white/75 hover:bg-white/6 hover:text-white',
                    )}
                  >
                    <I d={ICONES[l.icone]} />
                    {l.label}
                    {l.to === URL_A_CONFIRMER && aConfirmer > 0 && <Compteur n={aConfirmer} className="ml-auto" />}
                    {l.to === '/paiements' && paiements > 0 && <Compteur n={paiements} label={`${paiements} paiement(s) à vérifier ou à recevoir des livreurs`} className="ml-auto" />}
                    {l.to === '/clients' && agrements > 0 && <Compteur n={agrements} label={`${agrements} agrément(s) à vérifier`} className="ml-auto" />}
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
      <aside ref={tiroir} {...handlers} data-ouvert={menu || undefined} aria-label="Menu"
        className="tiroir fixed inset-y-0 left-0 z-40 flex w-[232px] flex-col bg-officine-deep lg:sticky lg:top-0 lg:h-screen">
        <div className="flex h-14 items-center gap-2.5 border-b border-white/10 px-5">
          <svg viewBox="0 0 32 32" className="size-7" aria-hidden><rect width="32" height="32" rx="7" fill="#F6D04D" /><path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#123A33" /></svg>
          <span className="text-[17px] font-semibold tracking-tight text-white">TrustPharma</span>
        </div>
        <div className="flex-1 overflow-y-auto">
          {nav}
          <div className="px-3 pb-4">
            <a href="/boutique/" target="_blank" rel="noreferrer" className="appui flex h-8 items-center gap-2.5 rounded-md px-2 text-[13.5px] text-white/75 hover:bg-white/6 hover:text-white">
              <I d={ICONES.boutique} /> Boutique en ligne <span aria-hidden className="text-white/45">↗</span>
            </a>
          </div>
        </div>
        <div className="border-t border-white/10 p-3">
          <div className="px-2 text-[13px] font-medium text-white">{[user?.prenom, user?.nom].filter(Boolean).join(' ')}</div>
          <div className="px-2 text-[12px] text-white/55">{user?.roles.map((r) => LIBELLES_ROLES[r]).join(', ')}</div>
          <button onClick={deconnecter} className="appui mt-2 flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] text-white/70 hover:bg-white/6 hover:text-white">
            <I d={ICONES.sortie} /> Se déconnecter
          </button>
        </div>
      </aside>
      <div ref={voile} data-ouvert={menu || undefined} className="voile fixed inset-0 z-30 bg-officine-deep/40 lg:hidden" onClick={() => setMenu(false)} aria-hidden />

      <div className="flex min-w-0 flex-col">
        <div className="materiau sticky top-0 z-20 flex h-14 items-center gap-3 px-4 lg:px-8" data-defile={defile || undefined}>
          <button className="appui relative rounded-md p-1.5 text-ink hover:bg-sunken lg:hidden" onClick={() => setMenu(true)} aria-label="Ouvrir le menu" aria-expanded={menu}>
            <svg viewBox="0 0 20 20" className="size-5" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M3 5h14M3 10h14M3 15h14" /></svg>
            {aConfirmer + agrements + paiements > 0 && <span className="absolute right-0.5 top-0.5 size-2.5 rounded-full bg-etiquette ring-2 ring-paper" aria-label={`${aConfirmer} commande(s) en ligne à confirmer`} />}
          </button>
          {!livreurSeul && <Scan />}
        </div>
        <main key={loc.pathname} className="page-in mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
