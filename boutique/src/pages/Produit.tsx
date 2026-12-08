import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useApi } from '../lib/hooks';
import { usePanier } from '../lib/panier';
import { useCompte } from '../lib/compte';
import { prix } from '../lib/format';
import { Badges, Chargement, Erreur, ImageProduit, Quantite } from '../components/ui';

export function Produit() {
  const { id } = useParams();
  const { data: p, erreur } = useApi<any>(`/produits/${id}`);
  const { ajouter, articles } = usePanier();
  const { compte } = useCompte();
  const [q, setQ] = useState(1);
  const [ajoute, setAjoute] = useState(false);
  if (erreur) return <Erreur message={erreur} />;
  if (!p) return <Chargement />;
  const dansPanier = articles.find((a) => a.id_produit === p.id_produit)?.quantite ?? 0;
  const bloque = p.reserve_pro && compte && !compte.professionnel_agree;
  const ajouterAuPanier = () => {
    ajouter({ id_produit: p.id_produit, designation: p.designation, prix_vente: p.prix_vente, image_maj: p.image_maj, quantite_max: p.quantite_max, sur_ordonnance: p.sur_ordonnance, reserve_pro: p.reserve_pro }, q);
    setAjoute(true);
  };

  return (
    <>
      <Link to="/" className="mb-4 inline-block text-[15px] text-officine hover:underline">← Catalogue</Link>
      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ImageProduit produit={p} className="aspect-square rounded-3xl border border-line" />
        <div className="flex flex-col gap-4">
          <div className="text-[14px] text-muted">{[p.categorie, p.forme, p.laboratoire].filter(Boolean).join(' · ')}</div>
          <h1 className="text-[clamp(26px,3.5vw,36px)] font-semibold leading-tight tracking-tight [text-wrap:balance]">{p.designation}</h1>
          <Badges p={p} />
          <div className="text-[30px] font-semibold tabular-nums">{prix(p.prix_vente)} <span className="text-[15px] font-normal text-muted">l’unité</span></div>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 border-y border-line py-4 text-[15px]">
            <dt className="text-muted">Molécule (DCI)</dt><dd>{p.dci ?? '—'}</dd>
            <dt className="text-muted">Dosage</dt><dd>{p.dosage_mg ? `${p.dosage_mg} mg` : '—'}</dd>
            <dt className="text-muted">Référence</dt><dd className="font-mono text-[14px]">{p.code_produit}</dd>
            <dt className="text-muted">Disponibilité</dt><dd>{p.disponible ? (p.quantite_max >= 500 ? 'En stock' : `${p.quantite_max} en stock`) : 'Rupture de stock'}</dd>
          </dl>
          {p.reserve_pro && <p className="rounded-xl bg-alerte-soft px-4 py-3 text-[14.5px] text-alerte">Produit réservé aux officines et établissements disposant d’un numéro d’agrément.</p>}
          {!p.reserve_pro && p.sur_ordonnance && <p className="rounded-xl bg-info-soft px-4 py-3 text-[14.5px] text-info">Sur ordonnance : vous indiquerez la référence de l’ordonnance et le prescripteur à la commande. L’original est contrôlé à la livraison.</p>}
          {p.disponible && !bloque ? (
            <div className="flex flex-wrap items-center gap-3">
              <Quantite valeur={q} max={Math.max(1, p.quantite_max - dansPanier)} onChange={(v) => { setQ(Math.min(v, Math.max(1, p.quantite_max - dansPanier))); setAjoute(false); }} />
              <button className="btn btn-primaire flex-1 sm:flex-none" disabled={dansPanier >= p.quantite_max} onClick={ajouterAuPanier}>Ajouter au panier</button>
            </div>
          ) : !p.disponible ? <p className="text-muted">Ce produit sera de nouveau commandable dès la prochaine réception.</p> : null}
          {ajoute && (
            <div className="apparait flex flex-wrap items-center gap-3 rounded-xl bg-conforme-soft px-4 py-3 text-conforme" role="status">
              Ajouté au panier ({dansPanier} au total).
              <Link to="/panier" className="font-semibold underline">Voir le panier</Link>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
