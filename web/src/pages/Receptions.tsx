import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { useApi, useDebounce } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { dateHeure, nombre, plusJours, today } from '../lib/format';
import { Button, Chargement, Code, Definition, Erreur, LotTag, PageHeader, Panel, Pastille, Recherche, Statut, TableWrap, Vide, useToast, cx } from '../components/ui';

export function Receptions() {
  const [q, setQ] = useState('');
  const dq = useDebounce(q);
  const { data, erreur } = useApi<any[]>(`/receptions${qs({ q: dq })}`, [dq]);
  const { data: aRecevoir } = useApi<any[]>('/achats?statut=VALIDÉ');
  const { data: partiels } = useApi<any[]>('/achats?statut=PARTIELLEMENT_REÇU');
  const { peut } = useAuth();
  const nav = useNavigate();
  const attente = [...(aRecevoir ?? []), ...(partiels ?? [])];
  return (
    <>
      <PageHeader titre="Réceptions" sousTitre="Marchandises reçues, enregistrées lot par lot"
        actions={peut('MAGASINIER') && <Button variante="primaire" onClick={() => nav('/receptions/nouvelle')}>Nouvelle réception</Button>} />
      {attente.length > 0 && (
        <Panel titre={`En attente de livraison (${attente.length})`} flush className="mb-5">
          <ul className="divide-y divide-line">
            {attente.map((b) => (
              <li key={b.id_bc} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                <span className="flex flex-wrap items-center gap-3"><Code>{b.reference_bc}</Code><span>{b.raison_sociale}</span><Statut valeur={b.statut} /></span>
                {peut('MAGASINIER') && <Button petit onClick={() => nav(`/receptions/nouvelle?bc=${b.id_bc}`)}>Réceptionner</Button>}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <div className="mb-3"><Recherche valeur={q} onChange={setQ} placeholder="Référence, bon de commande, BL, fournisseur" /></div>
      {erreur && <Erreur message={erreur} />}
      <Panel flush>
        {!data ? <Chargement /> : data.length === 0 ? <Vide>Aucune réception enregistrée.</Vide> : (
          <TableWrap><table className="table-tp">
            <thead><tr><th>Référence</th><th>Date</th><th>Bon de commande</th><th>Fournisseur</th><th>BL</th><th className="num">Lots</th><th className="num">Reçu</th><th className="num">Refusé</th><th>Par</th></tr></thead>
            <tbody>{data.map((r) => (
              <tr key={r.id_reception} className="cliquable" onClick={() => nav(`/receptions/${r.id_reception}`)}>
                <td><Code>{r.reference_reception}</Code></td><td className="text-muted">{dateHeure(r.date_reception)}</td><td><Code>{r.reference_bc}</Code></td>
                <td>{r.raison_sociale}</td><td><Code className="text-muted">{r.numero_bl ?? '—'}</Code></td><td className="num">{r.nb_lots}</td>
                <td className="num">{nombre(r.unites_recues)}</td><td className={cx('num', r.unites_refusees > 0 && 'text-alerte')}>{r.unites_refusees || '—'}</td><td className="text-muted">{r.login}</td>
              </tr>))}
            </tbody></table></TableWrap>
        )}
      </Panel>
    </>
  );
}

interface LotSaisi {
  id_ligne_bc: number; quantite_recue: string; quantite_refusee: string; motif_refus: string; mode: 'nouveau' | 'existant'; id_lot: string;
  numero_lot_fabricant: string; date_fabrication: string; date_peremption: string; id_emplacement: string; quarantaine: boolean;
}
const nouveauLot = (id_ligne_bc: number, reste = 0): LotSaisi => ({
  id_ligne_bc, quantite_recue: reste ? String(reste) : '', quantite_refusee: '', motif_refus: '', mode: 'nouveau', id_lot: '',
  numero_lot_fabricant: '', date_fabrication: '', date_peremption: '', id_emplacement: '', quarantaine: false,
});

export function ReceptionForm() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [idBc, setIdBc] = useState(sp.get('bc') ?? '');
  const { data: v } = useApi<any[]>('/achats?statut=VALIDÉ');
  const { data: p } = useApi<any[]>('/achats?statut=PARTIELLEMENT_REÇU');
  const { data: bc } = useApi(idBc ? `/achats/${idBc}` : null, [idBc]);
  const { data: emplacements } = useApi<any[]>('/emplacements');
  const [bl, setBl] = useState('');
  const [saisie, setSaisie] = useState<LotSaisi[]>([]);
  const [lotsExistants, setLotsExistants] = useState<Record<number, any[]>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    if (!bc) return;
    setSaisie(bc.lignes.filter((l: any) => l.quantite_recue < l.quantite_commandee).map((l: any) => nouveauLot(l.id_ligne_bc, l.quantite_commandee - l.quantite_recue)));
    Promise.all(bc.lignes.map((l: any) => api.get(`/lots?produit=${l.id_produit}`).then((lots) => [l.id_ligne_bc, lots.filter((x: any) => !['PÉRIMÉ', 'RAPPELÉ'].includes(x.statut))] as const)))
      .then((e) => setLotsExistants(Object.fromEntries(e)));
  }, [bc]);

  const maj = (i: number, k: keyof LotSaisi, val: any) => setSaisie((s) => s.map((x, j) => (j === i ? { ...x, [k]: val } : x)));
  const enregistrer = async () => {
    setEnvoi(true); setErreur(null);
    try {
      const lignes = saisie.filter((s) => Number(s.quantite_recue || 0) + Number(s.quantite_refusee || 0) > 0).map((s) => ({
        id_ligne_bc: s.id_ligne_bc, quantite_recue: Number(s.quantite_recue || 0), quantite_refusee: Number(s.quantite_refusee || 0), motif_refus: s.motif_refus || null,
        ...(s.mode === 'existant' ? { id_lot: Number(s.id_lot) || null } : {
          numero_lot_fabricant: s.numero_lot_fabricant || null, date_fabrication: s.date_fabrication || null, date_peremption: s.date_peremption || null,
          id_emplacement: s.id_emplacement ? Number(s.id_emplacement) : null, quarantaine: s.quarantaine,
        }),
      }));
      const r = await api.post('/receptions', { id_bc: Number(idBc), numero_bl: bl || null, lignes });
      toast(`Réception ${r.reference_reception} enregistrée : ${r.lignes.length} lot(s)`);
      nav(`/receptions/${r.id_reception}`);
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };

  const attente = [...(v ?? []), ...(p ?? [])];
  return (
    <>
      <PageHeader retour={<Link to="/receptions" className="text-officine hover:underline">Réceptions</Link>} titre="Nouvelle réception"
        sousTitre="Chaque ligne reçue crée ou complète un lot. Le numéro LOT-AAMM-NNN est attribué à l’enregistrement." />
      <Panel className="mb-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-[13px] font-medium">Bon de commande</span>
            <select className="field" value={idBc} onChange={(e) => setIdBc(e.target.value)}>
              <option value="">Choisir un bon validé…</option>
              {attente.map((b) => <option key={b.id_bc} value={b.id_bc}>{b.reference_bc} · {b.raison_sociale}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium">N° du bon de livraison</span>
            <input className="field font-mono" value={bl} onChange={(e) => setBl(e.target.value)} />
          </label>
        </div>
      </Panel>

      {bc && bc.lignes.map((l: any) => {
        const reste = l.quantite_commandee - l.quantite_recue;
        const idx = saisie.map((s, i) => [s, i] as const).filter(([s]) => s.id_ligne_bc === l.id_ligne_bc);
        const froid = l.temperature_max != null && l.temperature_max <= 8;
        return (
          <Panel key={l.id_ligne_bc} className="mb-4"
            titre={<span className="flex flex-wrap items-center gap-2"><Code>{l.code_produit}</Code> {l.designation} {froid && <Pastille ton="info">2–8 °C</Pastille>}</span>}
            actions={<span className="text-[13px] text-muted">Reste à recevoir <strong className="text-ink tabular-nums">{nombre(reste)}</strong> / {nombre(l.quantite_commandee)}</span>}>
            {reste <= 0 ? <p className="text-muted">Ligne entièrement reçue.</p> : (
              <div className="flex flex-col gap-3">
                {idx.map(([s, i], n) => (
                  <div key={i} className="rounded-md border border-line bg-paper/60 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[13px] font-medium">Lot {n + 1}</span>
                      <div className="flex items-center gap-2">
                        <select className="field h-8 w-auto text-[13px]" value={s.mode} onChange={(e) => maj(i, 'mode', e.target.value)} aria-label="Type de lot">
                          <option value="nouveau">Nouveau lot</option>
                          <option value="existant" disabled={!lotsExistants[l.id_ligne_bc]?.length}>Compléter un lot existant</option>
                        </select>
                        {idx.length > 1 && <Button petit variante="discret" onClick={() => setSaisie(saisie.filter((_, j) => j !== i))}>Retirer</Button>}
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                      <label className="flex flex-col gap-1"><span className="text-[12.5px] text-muted">Qté reçue</span><input className="field text-right" type="number" min={0} value={s.quantite_recue} onChange={(e) => maj(i, 'quantite_recue', e.target.value)} /></label>
                      <label className="flex flex-col gap-1"><span className="text-[12.5px] text-muted">Qté refusée</span><input className="field text-right" type="number" min={0} value={s.quantite_refusee} onChange={(e) => maj(i, 'quantite_refusee', e.target.value)} /></label>
                      {s.mode === 'existant' ? (
                        <label className="flex flex-col gap-1 lg:col-span-4"><span className="text-[12.5px] text-muted">Lot existant</span>
                          <select className="field font-mono" value={s.id_lot} onChange={(e) => maj(i, 'id_lot', e.target.value)}>
                            <option value="">Choisir…</option>
                            {lotsExistants[l.id_ligne_bc]?.map((x) => <option key={x.id_lot} value={x.id_lot}>{x.numero_lot} · pér. {x.date_peremption} · {x.code_emplacement ?? 'sans emplacement'}</option>)}
                          </select>
                        </label>
                      ) : <>
                        <label className="flex flex-col gap-1"><span className="text-[12.5px] text-muted">Lot fabricant</span><input className="field font-mono" value={s.numero_lot_fabricant} onChange={(e) => maj(i, 'numero_lot_fabricant', e.target.value)} /></label>
                        <label className="flex flex-col gap-1"><span className="text-[12.5px] text-muted">Fabrication</span><input className="field" type="date" max={today()} value={s.date_fabrication} onChange={(e) => maj(i, 'date_fabrication', e.target.value)} /></label>
                        <label className="flex flex-col gap-1"><span className="text-[12.5px] text-muted">Péremption</span><input className="field" type="date" min={plusJours(1)} value={s.date_peremption} onChange={(e) => maj(i, 'date_peremption', e.target.value)} required /></label>
                        <label className="flex flex-col gap-1"><span className="text-[12.5px] text-muted">Emplacement</span>
                          <select className="field font-mono" value={s.id_emplacement} onChange={(e) => maj(i, 'id_emplacement', e.target.value)}>
                            <option value="">—</option>
                            {emplacements?.filter((e) => e.actif && (!froid || e.temperature_controlee)).map((e) => <option key={e.id_emplacement} value={e.id_emplacement}>{e.code_emplacement}{e.zone ? ` · ${e.zone}` : ''}</option>)}
                          </select>
                        </label>
                      </>}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-4">
                      {Number(s.quantite_refusee) > 0 && <input className="field max-w-md" placeholder="Motif du refus (obligatoire)" value={s.motif_refus} onChange={(e) => maj(i, 'motif_refus', e.target.value)} />}
                      {s.mode === 'nouveau' && <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="size-4 accent-officine" checked={s.quarantaine} onChange={(e) => maj(i, 'quarantaine', e.target.checked)} /> Mettre en quarantaine (contrôle qualité avant vente)</label>}
                    </div>
                  </div>
                ))}
                <div><Button petit variante="discret" onClick={() => setSaisie([...saisie, nouveauLot(l.id_ligne_bc)])}>Ajouter un autre lot pour ce produit</Button></div>
              </div>
            )}
          </Panel>
        );
      })}
      {erreur && <div className="mb-4"><Erreur message={erreur} /></div>}
      {bc && <div className="flex justify-end gap-2"><Button onClick={() => nav(-1)}>Annuler</Button><Button variante="primaire" chargement={envoi} onClick={enregistrer}>Enregistrer la réception</Button></div>}
    </>
  );
}

export function ReceptionDetail() {
  const { id } = useParams();
  const { data: r, erreur } = useApi(`/receptions/${id}`, [id]);
  const nav = useNavigate();
  if (erreur) return <Erreur message={erreur} />;
  if (!r) return <Chargement />;
  return (
    <>
      <PageHeader retour={<Link to="/receptions" className="text-officine hover:underline">Réceptions</Link>}
        titre={<Code className="text-[22px] font-semibold">{r.reference_reception}</Code>} sousTitre={r.raison_sociale} />
      <Panel titre="Informations" className="mb-5">
        <Definition items={[['Date', dateHeure(r.date_reception)], ['Bon de commande', <Link to={`/achats/${r.id_bc}`} className="hover:underline"><Code>{r.reference_bc}</Code></Link>], ['Bon de livraison', r.numero_bl && <Code>{r.numero_bl}</Code>], ['Réceptionné par', r.login]]} />
      </Panel>
      <Panel titre="Lots reçus" flush>
        <TableWrap><table className="table-tp">
          <thead><tr><th>Lot</th><th>Produit</th><th>Lot fabricant</th><th>Emplacement</th><th>Statut du lot</th><th className="num">Reçu</th><th className="num">Refusé</th><th /></tr></thead>
          <tbody>{r.lignes.map((l: any) => (
            <tr key={l.id_ligne_rec} className="cliquable" onClick={() => nav(`/lots/${l.id_lot}`)}>
              <td><LotTag numero={l.numero_lot} peremption={l.date_peremption} jours={Math.round((new Date(l.date_peremption).getTime() - Date.now()) / 864e5)} /></td>
              <td><span className="block max-w-[260px] truncate">{l.designation}</span></td><td><Code className="text-muted">{l.numero_lot_fabricant ?? '—'}</Code></td>
              <td><Code>{l.code_emplacement ?? '—'}</Code></td><td><Statut valeur={l.statut_lot} /></td><td className="num">{nombre(l.quantite_recue)}</td>
              <td className={cx('num', l.quantite_refusee > 0 && 'text-alerte')} title={l.motif_refus ?? undefined}>{l.quantite_refusee || '—'}</td>
              <td className="num"><a href={`/api/lots/${l.id_lot}/etiquette.pdf`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-[13px] text-officine hover:underline">Étiquette</a></td>
            </tr>))}
          </tbody></table></TableWrap>
      </Panel>
    </>
  );
}
