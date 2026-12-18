import { useState } from 'react';
import { Link } from 'react-router-dom';
import { qs } from '../lib/api';
import { useApi, useDebounce } from '../lib/hooks';
import { date, montant, nombre } from '../lib/format';
import { Chargement, Code, Erreur, Filtres, PageHeader, Panel, Pastille, TableWrap, Vide, cx } from '../components/ui';

const SITUATIONS: Record<string, [string, 'alerte' | 'vigilance' | 'info' | 'neutre' | 'conforme']> = {
  RUPTURE: ['Rupture', 'alerte'],
  A_COMMANDER: ['À commander', 'vigilance'],
  SURSTOCK: ['Surstock', 'info'],
  SANS_VENTE: ['Sans vente', 'neutre'],
  NORMAL: ['Normal', 'conforme'],
};
type Filtre = '' | 'A' | 'B' | 'C' | 'RUPTURE' | 'A_COMMANDER' | 'SURSTOCK';
const dec = (v: number | null, n = 2) => (v == null ? '—' : v.toLocaleString('fr-FR', { maximumFractionDigits: n }));

function Kpi({ libelle, valeur, detail, ton }: { libelle: string; valeur: string; detail?: string; ton?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3">
      <div className="text-[12.5px] text-muted">{libelle}</div>
      <div className={cx('text-[22px] font-semibold tabular-nums leading-tight', ton)}>{valeur}</div>
      {detail && <div className="text-[12px] text-muted">{detail}</div>}
    </div>
  );
}

export function Analyse() {
  const [jours, setJours] = useState('365');
  const [coutCmd, setCoutCmd] = useState('10000');
  const [taux, setTaux] = useState('20');
  const [filtre, setFiltre] = useState<Filtre>('');
  const p = useDebounce({ jours, cout_commande: coutCmd, taux_possession: String(Number(taux) / 100) }, 400);
  const { data, erreur } = useApi<any>(`/analyse/stock${qs(p)}`, [p.jours, p.cout_commande, p.taux_possession]);
  const s = data?.synthese;
  const liste = (data?.produits ?? []).filter((x: any) => !filtre || x.classe === filtre || x.situation === filtre);
  return (
    <>
      <PageHeader titre="Analyse des stocks" sousTitre="Classification ABC, rotation, couverture et quantité économique, calculées sur les ventes validées" />
      <Panel className="mb-5" titre="Hypothèses">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="text-[13px]">Période observée (jours)<input className="field mt-1" type="number" min={30} max={730} value={jours} onChange={(e) => setJours(e.target.value)} /></label>
          <label className="text-[13px]">Coût de passation d’une commande<input className="field mt-1" type="number" min={0} value={coutCmd} onChange={(e) => setCoutCmd(e.target.value)} /></label>
          <label className="text-[13px]">Coût de possession annuel (% de la valeur)<input className="field mt-1" type="number" min={1} max={100} value={taux} onChange={(e) => setTaux(e.target.value)} /></label>
        </div>
        <p className="mt-3 text-[12.5px] text-muted">
          Rotation = coût des ventes annualisé ÷ valeur du stock. Couverture = stock disponible ÷ demande journalière.
          Quantité économique (Wilson) = √(2 × demande annuelle × coût de commande ÷ coût de possession unitaire).
          Point de commande = demande journalière × délai fournisseur + stock de sécurité. Classe A tant que le CA cumulé ne dépasse pas 80 %, B jusqu’à 95 %, C au-delà (règle du rapport).
        </p>
      </Panel>
      {erreur && <Erreur message={erreur} />}
      {!data ? <Chargement /> : <>
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi libelle="Chiffre d’affaires" valeur={montant(s.ca)} detail={s.marge !== undefined ? `marge ${montant(s.marge)}` : undefined} />
          {s.valeur_stock !== undefined
            ? <Kpi libelle="Valeur du stock (coût d’achat)" valeur={montant(s.valeur_stock)} detail={`possession ${montant(s.cout_possession)} / an`} />
            : <Kpi libelle="Produits analysés" valeur={nombre(data.produits.length)} detail="Coûts réservés aux rôles financiers" />}
          <Kpi libelle="Rotation" valeur={`${dec(s.rotation)} fois / an`} detail={s.couverture_jours != null ? `${nombre(Math.round(s.couverture_jours))} jours de stock` : undefined} />
          <Kpi libelle="Ruptures · à commander · surstocks" valeur={`${s.ruptures} · ${s.a_commander} · ${s.surstocks}`}
            detail={s.valeur_perimee > 0 ? `${montant(s.valeur_perimee)} de lots périmés` : 'aucun lot périmé en stock'} ton={s.ruptures > 0 ? 'text-alerte' : undefined} />
        </div>
        <div className="mb-5 grid gap-3 sm:grid-cols-3">
          {s.par_classe.map((c: any) => (
            <div key={c.classe} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
              <span className="grid size-9 place-items-center rounded-lg bg-officine/10 text-[17px] font-bold text-officine">{c.classe}</span>
              <div className="text-[13px]"><strong>{c.produits} produit(s)</strong> · {dec(c.part_ca, 1)} % du CA<div className="text-muted">{montant(c.ca)}</div></div>
            </div>
          ))}
        </div>
        <div className="mb-3"><Filtres<Filtre> valeur={filtre} onChange={setFiltre}
          options={[['', 'Tous'], ['A', 'Classe A'], ['B', 'Classe B'], ['C', 'Classe C'], ['RUPTURE', 'Ruptures'], ['A_COMMANDER', 'À commander'], ['SURSTOCK', 'Surstocks']]} /></div>
        <Panel flush>
          {liste.length === 0 ? <Vide>Aucun produit.</Vide> : (
            <TableWrap><table className="table-tp">
              <thead><tr>
                <th>Classe</th><th>Produit</th><th className="num">Vendu</th><th className="num">CA</th><th className="num">% cumulé</th>
                <th className="num">Stock dispo.</th><th className="num">Rotation</th><th className="num">Couverture (j)</th>
                <th className="num">Point de cde</th><th className="num">Qté éco.</th><th>Prochaine péremption</th><th>Situation</th>
              </tr></thead>
              <tbody>{liste.map((x: any) => {
                const [lib, ton] = SITUATIONS[x.situation];
                return (
                  <tr key={x.id_produit}>
                    <td><span className="font-bold text-officine">{x.classe}</span></td>
                    <td><Link to={`/produits/${x.id_produit}`} className="block max-w-[240px] truncate hover:underline">{x.designation}</Link><Code className="text-[11.5px] text-muted">{x.code_produit}</Code></td>
                    <td className="num">{nombre(x.qte_vendue)}</td><td className="num">{montant(x.ca, false)}</td><td className="num text-muted">{dec(x.part_cumulee, 1)} %</td>
                    <td className="num font-medium">{nombre(x.stock_disponible)}</td><td className="num">{dec(x.rotation)}</td>
                    <td className="num">{x.couverture_jours == null ? '—' : nombre(Math.round(x.couverture_jours))}</td>
                    <td className="num">{nombre(x.point_commande)}</td><td className="num">{x.quantite_economique == null ? '—' : nombre(x.quantite_economique)}</td>
                    <td className="whitespace-nowrap text-[13px] text-muted">{date(x.prochaine_peremption)}</td>
                    <td><Pastille ton={ton}>{lib}</Pastille></td>
                  </tr>
                );
              })}</tbody>
            </table></TableWrap>
          )}
        </Panel>
      </>}
    </>
  );
}
