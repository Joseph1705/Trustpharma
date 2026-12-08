import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

/** Copie des infos utiles au moment de l'ajout ; prix et stock sont revérifiés par le serveur à la commande. */
export interface ArticlePanier {
  id_produit: number; designation: string; prix_vente: number; image_maj: string | null;
  quantite: number; quantite_max: number; sur_ordonnance: boolean; reserve_pro: boolean;
}

const CLE = 'tp_panier_v1';
function lire(): ArticlePanier[] {
  try { const v = JSON.parse(localStorage.getItem(CLE) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

const Ctx = createContext<{
  articles: ArticlePanier[]; nb: number; total: number;
  ajouter: (p: Omit<ArticlePanier, 'quantite'>, q: number) => void;
  changer: (id: number, q: number) => void; retirer: (id: number) => void; vider: () => void;
}>(null!);

export function PanierProvider({ children }: { children: ReactNode }) {
  const [articles, setArticles] = useState<ArticlePanier[]>(lire);
  useEffect(() => { try { localStorage.setItem(CLE, JSON.stringify(articles)); } catch { /* stockage indisponible */ } }, [articles]);
  // Panier partagé entre onglets
  useEffect(() => {
    const f = (e: StorageEvent) => { if (e.key === CLE) setArticles(lire()); };
    addEventListener('storage', f);
    return () => removeEventListener('storage', f);
  }, []);
  const borne = (q: number, max: number) => Math.max(1, Math.min(Math.floor(q) || 1, Math.max(max, 1)));
  const ajouter = (p: Omit<ArticlePanier, 'quantite'>, q: number) => setArticles((a) => {
    const ex = a.find((x) => x.id_produit === p.id_produit);
    if (ex) return a.map((x) => (x.id_produit === p.id_produit ? { ...x, ...p, quantite: borne(x.quantite + q, p.quantite_max) } : x));
    return [...a, { ...p, quantite: borne(q, p.quantite_max) }];
  });
  const changer = (id: number, q: number) => setArticles((a) => a.map((x) => (x.id_produit === id ? { ...x, quantite: borne(q, x.quantite_max) } : x)));
  const retirer = (id: number) => setArticles((a) => a.filter((x) => x.id_produit !== id));
  const vider = () => setArticles([]);
  const nb = articles.reduce((s, a) => s + a.quantite, 0);
  const total = articles.reduce((s, a) => s + a.quantite * a.prix_vente, 0);
  return <Ctx.Provider value={{ articles, nb, total, ajouter, changer, retirer, vider }}>{children}</Ctx.Provider>;
}
export const usePanier = () => useContext(Ctx);
