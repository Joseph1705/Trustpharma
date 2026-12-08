import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

export function useApi<T = any>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const seq = useRef(0);
  const recharger = useCallback(async () => {
    if (!url) return;
    const n = ++seq.current;
    try { const d = await api.get<T>(url); if (n === seq.current) { setData(d); setErreur(null); } }
    catch (e: any) { if (n === seq.current) setErreur(e.message); }
  }, [url]);
  useEffect(() => { recharger(); }, [recharger]);
  return { data, erreur, recharger, setData };
}

export function useDebounce<T>(v: T, ms = 250) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}
