import { Link, useNavigate } from 'react-router-dom';
import { usePanier } from '../lib/panier';
import { useCompte } from '../lib/compte';
import { prix } from '../lib/format';
import { ImageProduit, Pastille, Quantite } from '../components/ui';

export function Panier() {
  const { articles, total, changer, retirer } = usePanier();
  const { compte } = useCompte();
  const nav = useNavigate();
  if (!articles.length) return (
    <div className="mx-auto max-w-[520px] rounded-3xl bg-paper px-6 py-14 text-center">
      <h1 className="text-[24px] font-semibold">Votre panier est vide</h1>
      <p className="mt-2 text-muted">Parcourez le catalogue : les prix et les quantités affichés viennent directement de notre stock.</p>
      <Link to="/" className="btn btn-primaire mt-6">Voir le catalogue</Link>
    </div>
  );
  return (
    <>
      <h1 className="mb-5 text-[28px] font-semibold tracking-tight">Panier</h1>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {articles.map((a) => (
            <li key={a.id_produit} className="flex flex-wrap items-center gap-4 p-4">
              <Link to={`/produits/${a.id_produit}`}><ImageProduit produit={a} className="size-20 rounded-xl border border-line" /></Link>
              <div className="min-w-[160px] flex-1">
                <Link to={`/produits/${a.id_produit}`} className="font-semibold hover:text-officine">{a.designation}</Link>
                <div className="text-[14px] text-muted">{prix(a.prix_vente)} l’unité</div>
                {a.sur_ordonnance && !a.reserve_pro && <div className="mt-1"><Pastille ton="info">Sur ordonnance</Pastille></div>}
                {a.reserve_pro && <div className="mt-1"><Pastille ton="alerte">Réservé aux professionnels</Pastille></div>}
              </div>
              <Quantite valeur={a.quantite} max={a.quantite_max} onChange={(v) => changer(a.id_produit, v)} />
              <div className="w-28 text-right font-semibold tabular-nums">{prix(a.quantite * a.prix_vente)}</div>
              <button className="text-[14px] text-muted underline hover:text-alerte" onClick={() => retirer(a.id_produit)}>Retirer</button>
            </li>
          ))}
        </ul>
        <aside className="h-fit rounded-2xl bg-paper p-5 lg:sticky lg:top-24">
          <div className="flex justify-between text-[15px]"><span>Sous-total</span><span className="tabular-nums">{prix(total)}</span></div>
          <p className="mt-1 text-[13px] text-muted">Le prix final et la disponibilité sont confirmés à la validation de la commande ; la TVA éventuelle figure sur la facture.</p>
          <button className="btn btn-primaire mt-4 w-full" onClick={() => nav(compte ? '/commander' : '/connexion?suite=/commander')}>
            {compte ? 'Passer la commande' : 'Se connecter pour commander'}
          </button>
          <Link to="/" className="mt-3 block text-center text-[14.5px] text-officine hover:underline">Continuer mes achats</Link>
        </aside>
      </div>
    </>
  );
}
