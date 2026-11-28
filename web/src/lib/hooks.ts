import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

export function useApi<T = any>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(!!url);
  const seq = useRef(0);

  const recharger = useCallback(async () => {
    if (!url) return;
    const n = ++seq.current;
    setChargement(true);
    try {
      const d = await api.get<T>(url);
      if (n === seq.current) { setData(d); setErreur(null); }
    } catch (e: any) {
      if (n === seq.current) setErreur(e.message);
    } finally {
      if (n === seq.current) setChargement(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);

  useEffect(() => { recharger(); }, [recharger]);
  return { data, erreur, chargement, recharger, setData };
}

export function useDebounce<T>(v: T, ms = 250) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}
