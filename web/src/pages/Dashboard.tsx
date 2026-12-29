import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../lib/hooks';
import { qs } from '../lib/api';
import { compact, date, dateCourte, dateHeure, montant, nombre, plusJours, today } from '../lib/format';
import { Chargement, Code, Erreur, Filtres, LotTag, PageHeader, Panel, Pastille, Statut, TableWrap, Vide } from '../components/ui';

type Periode = '7' | '30' | '90';
const SERIE = '#1a8f70';

function Indicateur({ label, valeur, detail }: { label: string; valeur: string; detail?: string }) {
  return (
    <div className="bg-surface px-5 py-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="mt-1 text-[19px] font-semibold leading-none tracking-tight tabular-nums sm:text-[26px]">{valeur}</div>
      {detail && <div className="mt-1.5 text-[12.5px] text-muted">{detail}</div>}
    </div>
  );
}

function InfoBulle({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2 text-[12.5px] shadow-lg">
      <div className="font-medium">{date(p.jour)}</div>
      <div className="mt-0.5 tabular-nums">{montant(p.chiffre_affaires)}</div>
      <div className="text-muted">{p.nb_ventes} vente{p.nb_ventes > 1 ? 's' : ''}</div>
    </div>
  );
}

/** Ce que le profil connecté a à faire maintenant, avec un lien direct vers chaque tâche. */
function AFaire() {
  const { data } = useApi<{ taches?: { cle: string; lien: string; n: number; libelle: string }[] }>('/notifications');
  const taches = data?.taches ?? [];
  if (!data) return null;
  return (
    <section className="mb-5 rounded-lg border border-line bg-paper p-4" aria-label="À faire">
      <div className="mb-2 text-[13.5px] font-semibold">À faire maintenant</div>
      {taches.length === 0 ? <p className="text-[13px] text-muted">Rien en attente pour vous.</p> : (
        <ul className="flex flex-wrap gap-2">
          {taches.map((t) => (
            <li key={t.cle}><Link to={t.lien} className="appui inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-[13px] hover:border-officine hover:text-officine">
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-etiquette px-1.5 text-[11.5px] font-semibold tabular-nums text-etiquette-ink">{t.n}</span>{t.libelle}
            </Link></li>))}
        </ul>
      )}
    </section>
  );
}

export function Dashboard() {
  const [periode, setPeriode] = useState<Periode>('30');
  const au = today();
  const du = plusJours(-(Number(periode) - 1));
  const { data: d, erreur } = useApi(`/dashboard${qs({ du, au })}`, [du]);
  const nav = useNavigate();

  if (erreur) return <Erreur message={erreur} />;
  if (!d) return <Chargement />;

  const lotsBloques = d.statuts_lots.filter((s: any) => ['QUARANTAINE', 'BLOQUÉ', 'RAPPELÉ', 'PÉRIMÉ'].includes(s.statut));

  return (
    <>
      <PageHeader
        titre="Tableau de bord"
        sousTitre={`Du ${date(du)} au ${date(au)}`}
        actions={<Filtres<Periode> valeur={periode} onChange={setPeriode} options={[['7', '7 jours'], ['30', '30 jours'], ['90', '90 jours']]} />}
      />
      <AFaire />

      <section className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-4">
        <Indicateur label="Chiffre d’affaires" valeur={montant(d.kpi.chiffre_affaires)} detail="Ventes validées sur la période" />
        <Indicateur label="Ventes" valeur={nombre(d.kpi.nb_ventes)} detail={`Panier moyen ${montant(d.kpi.panier_moyen)}`} />
        {d.stock.valeur_stock !== undefined
          ? <Indicateur label="Valeur du stock" valeur={montant(d.stock.valeur_stock)} detail="Au coût d’achat de chaque lot" />
          : <Indicateur label="Lots vendables" valeur={nombre(d.statuts_lots.find((x: any) => x.statut === 'DISPONIBLE')?.nb ?? 0)} detail="Lots disponibles en stock" />}
        <Indicateur label="Unités vendables" valeur={nombre(d.stock.unites_utilisables)} detail={`${d.stock.nb_produits} produits actifs`} />
      </section>

      <div className="mb-5 grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel titre="Chiffre d’affaires par jour">
          <div className="h-[260px]" role="img" aria-label={`Chiffre d'affaires quotidien du ${date(du)} au ${date(au)}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.par_jour} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap={2}>
                <CartesianGrid vertical={false} stroke="#e3e9e7" />
                <XAxis dataKey="jour" tickFormatter={(v) => dateCourte(v)} tick={{ fontSize: 11.5, fill: '#59696d' }} axisLine={{ stroke: '#d6dfdc' }} tickLine={false} minTickGap={24} />
                <YAxis tickFormatter={(v) => compact(v)} tick={{ fontSize: 11.5, fill: '#59696d' }} axisLine={false} tickLine={false} width={44} />
                <Tooltip content={<InfoBulle />} cursor={{ fill: 'rgba(26,143,112,0.08)' }} />
                <Bar dataKey="chiffre_affaires" fill={SERIE} radius={[4, 4, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {d.top_produits.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <div className="mb-2 text-[13px] font-medium">Produits les plus vendus</div>
              <ul className="flex flex-col gap-1.5">
                {d.top_produits.map((p: any) => {
                  const part = (p.chiffre_affaires / d.top_produits[0].chiffre_affaires) * 100;
                  return (
                    <li key={p.code_produit} className="grid grid-cols-[minmax(0,1fr)_110px_96px] items-center gap-3 text-[13px]">
                      <span className="truncate">{p.designation}</span>
                      <span className="h-1.5 rounded-full bg-sunken"><span className="block h-full rounded-full" style={{ width: `${part}%`, background: SERIE }} /></span>
                      <span className="text-right tabular-nums text-muted">{montant(p.chiffre_affaires, false)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </Panel>

        <Panel titre="À traiter" flush>
          <div className="divide-y divide-line">
            <div className="px-4 py-3">
              <div className="mb-2 flex items-baseline justify-between">
                <h3 className="text-[13px] font-medium">Produits sous le seuil</h3>
                <Link to="/produits" className="text-[12.5px] text-officine hover:underline">Voir le stock</Link>
              </div>
              {d.produits_sous_seuil.length === 0 ? <p className="text-[13px] text-muted">Aucun produit sous son seuil.</p> : (
                <ul className="flex flex-col gap-1.5">
                  {d.produits_sous_seuil.slice(0, 6).map((p: any) => (
                    <li key={p.id_produit}>
                      <Link to={`/produits/${p.id_produit}`} className="flex items-center justify-between gap-3 rounded text-[13px] hover:text-officine">
                        <span className="min-w-0 truncate">{p.designation}</span>
                        <span className="shrink-0 tabular-nums">
                          <span className={p.stock_utilisable === 0 ? 'font-semibold text-alerte' : 'font-semibold text-vigilance'}>{nombre(p.stock_utilisable)}</span>
                          <span className="text-muted"> / seuil {nombre(p.seuil_min)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="px-4 py-3">
              <div className="mb-2 flex items-baseline justify-between">
                <h3 className="text-[13px] font-medium">Péremption sous {d.jours_alerte_peremption} jours</h3>
                <Link to="/lots?etat=alerte" className="text-[12.5px] text-officine hover:underline">Tous les lots</Link>
              </div>
              {d.lots_proches_peremption.length === 0 ? <p className="text-[13px] text-muted">Aucun lot proche de sa péremption.</p> : (
                <ul className="flex flex-col gap-2">
                  {d.lots_proches_peremption.slice(0, 5).map((l: any) => (
                    <li key={l.id_lot}>
                      <Link to={`/lots/${l.id_lot}`} className="flex flex-col gap-0.5 rounded hover:text-officine">
                        <span className="truncate text-[13px]">{l.designation} <span className="text-muted">· {nombre(l.quantite_disponible)} u.</span></span>
                        <LotTag numero={l.numero_lot} peremption={l.date_peremption} jours={l.jours_avant_peremption} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {lotsBloques.length > 0 && (
              <div className="px-4 py-3">
                <h3 className="mb-2 text-[13px] font-medium">Lots retirés de la vente</h3>
                <div className="flex flex-wrap gap-2">
                  {lotsBloques.map((s: any) => (
                    <Link key={s.statut} to={`/lots?statut=${encodeURIComponent(s.statut)}`} className="inline-flex items-center gap-1.5 text-[13px]">
                      <Statut valeur={s.statut} /> <span className="tabular-nums text-muted">{s.nb} lot{s.nb > 1 ? 's' : ''}, {nombre(s.unites)} u.</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel titre="Ventes récentes" flush actions={<Link to="/ventes" className="text-[13px] text-officine hover:underline">Toutes les ventes</Link>}>
          {d.ventes_recentes.length === 0 ? <Vide>Aucune vente enregistrée.</Vide> : (
            <TableWrap>
              <table className="table-tp">
                <thead><tr><th>Référence</th><th>Client</th><th>Date</th><th>Statut</th><th className="num">Montant</th></tr></thead>
                <tbody>
                  {d.ventes_recentes.map((v: any) => (
                    <tr key={v.id_commande} className="cliquable" onClick={() => nav(`/ventes/${v.id_commande}`)}>
                      <td><Code>{v.reference_commande}</Code></td>
                      <td className="max-w-[220px] truncate">{v.client}</td>
                      <td className="text-muted">{dateHeure(v.date_commande)}</td>
                      <td><Statut valeur={v.statut} /></td>
                      <td className="num">{montant(v.montant_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
        </Panel>
        <Panel titre="Réceptions récentes" flush actions={<Link to="/receptions" className="text-[13px] text-officine hover:underline">Toutes</Link>}>
          {d.receptions_recentes.length === 0 ? <Vide>Aucune réception.</Vide> : (
            <ul className="divide-y divide-line">
              {d.receptions_recentes.map((r: any) => (
                <li key={r.id_reception}>
                  <Link to={`/receptions/${r.id_reception}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-paper">
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px]">{r.raison_sociale}</span>
                      <span className="text-[12.5px] text-muted"><Code className="text-muted">{r.reference_reception}</Code> · {date(r.date_reception)}</span>
                    </span>
                    <Pastille ton="conforme">{nombre(r.unites)} u.</Pastille>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
