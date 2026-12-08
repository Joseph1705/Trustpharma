import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';

export interface Compte {
  id_client: number; code_client: string; type_client: 'B2B' | 'B2C'; nom: string | null; prenom: string | null;
  raison_sociale: string | null; email: string; telephone: string | null; adresse: string | null; numero_agrement: string | null; agrement_verifie: boolean;
  libelle: string; professionnel_agree: boolean;
}

const Ctx = createContext<{
  compte: Compte | null; pret: boolean; setCompte: (c: Compte | null) => void; deconnecter: () => Promise<void>; recharger: () => Promise<void>;
}>(null!);

export function CompteProvider({ children }: { children: ReactNode }) {
  const [compte, setCompte] = useState<Compte | null>(null);
  const [pret, setPret] = useState(false);
  const recharger = useCallback(async () => {
    try { setCompte(await api.get<Compte>('/compte')); } catch { setCompte(null); } finally { setPret(true); }
  }, []);
  useEffect(() => { recharger(); }, [recharger]);
  const deconnecter = async () => { await api.post('/compte/deconnexion').catch(() => {}); setCompte(null); };
  return <Ctx.Provider value={{ compte, pret, setCompte, deconnecter, recharger }}>{children}</Ctx.Provider>;
}
export const useCompte = () => useContext(Ctx);
