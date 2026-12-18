let devise = 'CDF';
export const setDevise = (d: string) => { devise = d; };
export const getDevise = () => devise;

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const montant = (v: number | null | undefined, avecDevise = true) =>
  v == null || !Number.isFinite(v) ? '—' : `${Number.isInteger(v) || Math.abs(v) >= 1000 ? nf.format(Math.round(v)) : nf2.format(v)}${avecDevise ? ` ${devise}` : ''}`;
export const nombre = (v: number | null | undefined) => (v == null ? '—' : nf.format(v));

export const compact = (v: number) => {
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M`;
  if (Math.abs(v) >= 1_000) return `${(v / 1_000).toLocaleString('fr-FR', { maximumFractionDigits: 0 })} k`;
  return String(v);
};

export const date = (d: string | null | undefined) =>
  d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
export const dateCourte = (d: string | null | undefined) =>
  d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }) : '—';
export const dateHeure = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

export const today = () => new Date().toISOString().slice(0, 10);
export const plusJours = (n: number, from = new Date()) => {
  const d = new Date(from);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export const nomComplet = (u: { prenom?: string | null; nom?: string | null }) => [u.prenom, u.nom].filter(Boolean).join(' ');
