import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompte } from '../lib/compte';
import { usePanier } from '../lib/panier';
import { cx, prix } from '../lib/format';
import { Champ, Erreur } from '../components/ui';

type Mode = 'À_LA_LIVRAISON' | 'MOBILE_MONEY' | 'VIREMENT';
const MODES: [Mode, string, string][] = [
  ['À_LA_LIVRAISON', 'À la livraison', 'Espèces ou Mobile Money remis au livreur.'],
  ['MOBILE_MONEY', 'Mobile Money', 'Payez maintenant et indiquez le n° de transaction, ou plus tard depuis votre commande.'],
  ['VIREMENT', 'Virement bancaire', 'Indiquez la référence du virement ; nous le rapprochons avant livraison.'],
];

export function Commander() {
  const { compte, pret } = useCompte();
  const { articles, total, vider } = usePanier();
  const nav = useNavigate();
  const [f, setF] = useState({ adresse: compte?.adresse ?? '', telephone: compte?.telephone ?? '', mode: 'À_LA_LIVRAISON' as Mode, ref: '', ordo: '', prescripteur: '', note: '' });
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  // Le compte peut arriver après le premier rendu (accès direct à la page) : on préremplit alors.
  useEffect(() => {
    if (compte) setF((x) => ({ ...x, adresse: x.adresse || compte.adresse || '', telephone: x.telephone || compte.telephone || '' }));
  }, [compte]);
  if (!pret) return null;
  if (!compte) return <Navigate to="/connexion?suite=/commander" replace />;
  if (!articles.length) return <Navigate to="/panier" replace />;

  const besoinOrdo = !compte.professionnel_agree && articles.some((a) => a.sur_ordonnance && !a.reserve_pro);
  const reserves = !compte.professionnel_agree ? articles.filter((a) => a.reserve_pro) : [];
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const commander = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnvoi(true); setErreur(null);
    try {
      const c = await api.post('/commandes', {
        lignes: articles.map((a) => ({ id_produit: a.id_produit, quantite: a.quantite })),
        adresse_livraison: f.adresse, telephone_livraison: f.telephone, mode_paiement_prevu: f.mode,
        reference_paiement_client: f.mode !== 'À_LA_LIVRAISON' && f.ref ? f.ref : null,
        reference_ordonnance: besoinOrdo ? f.ordo : null, prescripteur: besoinOrdo ? f.prescripteur : null, note_client: f.note || null,
      });
      vider();
      nav(`/compte/commandes/${c.id_commande}?nouvelle=1`, { replace: true });
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };

  return (
    <form onSubmit={commander} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex flex-col gap-6">
        <h1 className="text-[28px] font-semibold tracking-tight">Finaliser la commande</h1>
        {reserves.length > 0 && <Erreur message={`${reserves.map((a) => a.designation).join(', ')} : réservé aux officines agréées. Retirez-le du panier pour continuer.`} />}
        <section className="flex flex-col gap-4 rounded-2xl border border-line p-5">
          <h2 className="text-[18px] font-semibold">Livraison</h2>
          <Champ label="Adresse de livraison" aide="Commune, quartier, avenue, numéro et point de repère"><textarea className="field" required value={f.adresse} onChange={set('adresse')} /></Champ>
          <Champ label="Téléphone du destinataire"><input className="field" type="tel" required autoComplete="tel" value={f.telephone} onChange={set('telephone')} /></Champ>
        </section>
        {besoinOrdo && (
          <section className="flex flex-col gap-4 rounded-2xl border border-info/30 bg-info-soft/50 p-5">
            <h2 className="text-[18px] font-semibold">Ordonnance</h2>
            <p className="text-[14.5px] text-muted">Votre panier contient un médicament sur ordonnance. L’original vous sera demandé à la livraison.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Champ label="Référence de l’ordonnance"><input className="field" required value={f.ordo} onChange={set('ordo')} /></Champ>
              <Champ label="Médecin prescripteur"><input className="field" required value={f.prescripteur} onChange={set('prescripteur')} /></Champ>
            </div>
          </section>
        )}
        <section className="flex flex-col gap-3 rounded-2xl border border-line p-5">
          <h2 className="text-[18px] font-semibold">Paiement</h2>
          {MODES.map(([m, titre, detail]) => (
            <label key={m} className={cx('flex cursor-pointer gap-3 rounded-xl border p-4', f.mode === m ? 'border-officine bg-officine-soft/60' : 'border-line')}>
              <input type="radio" name="mode" className="mt-1 size-5 accent-[#0f5c4c]" checked={f.mode === m} onChange={() => setF({ ...f, mode: m })} />
              <span><span className="block font-medium">{titre}</span><span className="text-[14px] text-muted">{detail}</span></span>
            </label>
          ))}
          {f.mode !== 'À_LA_LIVRAISON' && (
            <Champ label={f.mode === 'MOBILE_MONEY' ? 'N° de transaction Mobile Money (facultatif)' : 'Référence du virement (facultatif)'} aide="Vous pourrez aussi la renseigner plus tard depuis le suivi de commande.">
              <input className="field font-mono" value={f.ref} onChange={set('ref')} />
            </Champ>
          )}
          <Champ label="Note pour notre équipe (facultatif)"><textarea className="field" value={f.note} onChange={set('note')} /></Champ>
        </section>
      </div>
      <aside className="h-fit rounded-2xl bg-paper p-5 lg:sticky lg:top-24">
        <h2 className="mb-3 font-semibold">Récapitulatif</h2>
        <ul className="mb-3 flex flex-col gap-2 text-[14.5px]">
          {articles.map((a) => <li key={a.id_produit} className="flex justify-between gap-3"><span className="min-w-0">{a.quantite} × {a.designation}</span><span className="tabular-nums whitespace-nowrap">{prix(a.quantite * a.prix_vente)}</span></li>)}
        </ul>
        <div className="flex justify-between border-t border-line pt-3 text-[17px] font-semibold"><span>Total</span><span className="tabular-nums">{prix(total)}</span></div>
        <p className="mt-2 text-[13px] text-muted">Commande au nom de {compte.libelle} ({compte.code_client}). Nous la confirmons après vérification du stock{besoinOrdo ? ' et de l’ordonnance' : ''} ; la facture est alors émise.</p>
        {erreur && <div className="mt-3"><Erreur message={erreur} /></div>}
        <button className="btn btn-primaire mt-4 w-full" disabled={envoi || reserves.length > 0}>{envoi ? 'Envoi…' : 'Confirmer la commande'}</button>
        <Link to="/panier" className="mt-3 block text-center text-[14.5px] text-officine hover:underline">Modifier le panier</Link>
      </aside>
    </form>
  );
}
