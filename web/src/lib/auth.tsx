import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { setDevise } from './format';

export type Role = 'ADMINISTRATEUR' | 'RESPONSABLE_ACHATS' | 'MAGASINIER' | 'LIVREUR' | 'VENDEUR' | 'COMPTABLE' | 'RESPONSABLE';
export interface Utilisateur { id: number; login: string; nom: string; prenom: string | null; roles: Role[] }

interface AuthCtx {
  user: Utilisateur | null;
  chargement: boolean;
  connecter: (login: string, mdp: string) => Promise<void>;
  deconnecter: () => Promise<void>;
  peut: (...roles: Role[]) => boolean;
  /** Livreur sans autre rôle : ne voit que ses livraisons. */
  livreurSeul: boolean;
  /** Voit les coûts d'achat, la valeur du stock et les marges. */
  voitCouts: boolean;
  parametres: Record<string, string>;
  rechargerParametres: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Utilisateur | null>(null);
  const [chargement, setChargement] = useState(true);
  const [parametres, setParametres] = useState<Record<string, string>>({});

  const rechargerParametres = useCallback(async () => {
    const p = await api.get<Record<string, string>>('/parametres');
    setParametres(p);
    setDevise(p.devise ?? 'CDF');
  }, []);

  useEffect(() => {
    api.get<Utilisateur>('/auth/me')
      .then(async (u) => { setUser(u); await rechargerParametres(); })
      .catch(() => setUser(null))
      .finally(() => setChargement(false));
    const h = () => setUser(null);
    window.addEventListener('tp:deconnecte', h);
    return () => window.removeEventListener('tp:deconnecte', h);
  }, [rechargerParametres]);

  const connecter = async (login: string, mdp: string) => {
    const u = await api.post<Utilisateur>('/auth/login', { login, mot_de_passe: mdp });
    setUser(u);
    await rechargerParametres();
  };
  const deconnecter = async () => {
    await api.post('/auth/logout');
    setUser(null);
  };
  const peut = (...roles: Role[]) => !!user && (user.roles.includes('ADMINISTRATEUR') || roles.some((r) => user.roles.includes(r)));

  const livreurSeul = !!user && user.roles.length > 0 && user.roles.every((r) => r === 'LIVREUR');
  const voitCouts = peut('RESPONSABLE', 'RESPONSABLE_ACHATS', 'COMPTABLE');

  return <Ctx.Provider value={{ user, chargement, connecter, deconnecter, peut, livreurSeul, voitCouts, parametres, rechargerParametres }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export const LIBELLES_ROLES: Record<Role, string> = {
  ADMINISTRATEUR: 'Administrateur',
  RESPONSABLE_ACHATS: 'Responsable achats',
  MAGASINIER: 'Magasinier',
  LIVREUR: 'Livreur',
  VENDEUR: 'Vendeur',
  COMPTABLE: 'Comptable',
  RESPONSABLE: 'Responsable',
};
