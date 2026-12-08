let devise = 'CDF';
export const setDevise = (d: string) => { devise = d; };

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const prix = (v: number | null | undefined) =>
  v == null ? '—' : `${Number.isInteger(v) || Math.abs(v) >= 1000 ? nf.format(Math.round(v)) : nf2.format(v)} ${devise}`;
export const date = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
export const dateHeure = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export const STATUTS_CLIENT: Record<string, [string, string]> = {
  BROUILLON: ['Reçue, en attente de confirmation', 'bg-vigilance-soft text-vigilance'],
  'VALIDÉE': ['Confirmée, à régler', 'bg-info-soft text-info'],
  'PARTIELLEMENT_PAYÉE': ['Confirmée, payée en partie', 'bg-info-soft text-info'],
  'PAYÉE': ['Payée', 'bg-conforme-soft text-conforme'],
  'ANNULÉE': ['Annulée', 'bg-paper text-muted'],
};
export const MODES: Record<string, string> = { 'À_LA_LIVRAISON': 'Paiement à la livraison', MOBILE_MONEY: 'Mobile Money', VIREMENT: 'Virement bancaire' };
