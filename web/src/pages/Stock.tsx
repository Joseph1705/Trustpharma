import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { useApi, useDebounce } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { date, dateHeure, montant, nombre } from '../lib/format';
import {
  Button, Champ, Chargement, Code, DemandeMotif, Erreur, Filtres, LotTag, PageHeader, Panel, Pastille, Recherche, Statut, TableWrap, Vide, useToast, cx,
} from '../components/ui';

type Etat = 'en_stock' | 'utilisable' | 'alerte' | '';

export function Lots() {
  const { voitCouts } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const etat = (sp.get('etat') ?? (sp.get('statut') ? '' : 'en_stock')) as Etat;
  const statut = sp.get('statut') ?? '';
  const dq = useDebounce(q);
  const { data, erreur } = useApi<any[]>(`/lots${qs({ q: dq, etat, statut })}`, [dq, etat, statut]);
  const nav = useNavigate();
  const setEtat = (v: Etat) => setSp(v ? { etat: v } : { etat: '' });
  return (
    <>
      <PageHeader titre="Lots" sousTitre="Chaque lot porte son produit, sa péremption, son emplacement et son historique. Classés du plus proche au plus lointain de sa péremption (FEFO)." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Recherche valeur={q} onChange={setQ} placeholder="N° de lot, lot fabricant, produit" />
        <Filtres<Etat> valeur={etat} onChange={setEtat} options={[['en_stock', 'En stock'], ['utilisable', 'Vendables'], ['alerte', 'Péremption proche'], ['', 'Tous']]} />
        <select className="field w-auto" value={statut} onChange={(e) => setSp(e.target.value ? { statut: e.target.value, etat: '' } : {})} aria-label="Statut">
          <option value="">Tous les statuts</option>
          {['DISPONIBLE', 'QUARANTAINE', 'BLOQUÉ', 'RAPPELÉ', 'PÉRIMÉ', 'ÉPUISÉ'].map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}
        </select>
      </div>
      {erreur && <Erreur message={erreur} />}
      <Panel flush>
        {!data ? <Chargement /> : data.length === 0 ? <Vide>Aucun lot ne correspond à ces filtres.</Vide> : (
          <TableWrap><table className="table-tp">
            <thead><tr><th>Lot et péremption</th><th>Produit</th><th>Lot fabricant</th><th>Emplacement</th><th>Statut</th><th className="num">Disponible</th>{voitCouts && <th className="num">Valeur</th>}</tr></thead>
            <tbody>{data.map((l) => (
              <tr key={l.id_lot} className={cx('cliquable', l.quantite_disponible === 0 && 'opacity-55')} onClick={() => nav(`/lots/${l.id_lot}`)}>
                <td><LotTag numero={l.numero_lot} peremption={l.date_peremption} jours={l.jours_avant_peremption} /></td>
                <td><div className="max-w-[280px] truncate">{l.designation}</div><Code className="text-[11.5px] text-muted">{l.code_produit}</Code></td>
                <td><Code className="text-muted">{l.numero_lot_fabricant ?? '—'}</Code></td>
                <td><Code>{l.code_emplacement ?? '—'}</Code></td>
                <td><Statut valeur={l.statut} /></td>
                <td className="num">{nombre(l.quantite_disponible)}</td>
                {voitCouts && <td className="num text-muted">{montant(l.quantite_disponible * l.prix_achat_unitaire)}</td>}
              </tr>))}
            </tbody></table></TableWrap>
        )}
      </Panel>
    </>
  );
}

type Action = null | 'statut' | 'ajustement' | 'destruction' | 'transfert';

export function LotDetail() {
  const { id } = useParams();
  const { data: t, erreur, recharger } = useApi(`/lots/${id}`, [id]);
  const { data: emplacements } = useApi<any[]>('/emplacements');
  const [action, setAction] = useState<Action>(null);
  const [nouveauStatut, setNouveauStatut] = useState('QUARANTAINE');
  const [quantite, setQuantite] = useState('');
  const [sens, setSens] = useState<'1' | '-1'>('-1');
  const [dest, setDest] = useState('');
  const { peut, voitCouts } = useAuth();
  const toast = useToast();
  if (erreur) return <Erreur message={erreur} />;
  if (!t) return <Chargement />;
  const l = t.lot;
  const magasin = peut('MAGASINIER');
  const qualite = peut('MAGASINIER', 'RESPONSABLE');
  const bloque = ['PÉRIMÉ'].includes(l.statut);
  const ouvrir = (a: Action) => { setQuantite(''); setDest(''); setAction(a); };

  // Chronologie unique : réceptions, mouvements et décisions qualité
  const evenements = [
    ...t.mouvements.map((m: any) => ({ quand: m.date_mouvement, type: 'mvt', m })),
    ...t.journal.map((j: any) => ({ quand: j.date_action, type: 'journal', j })),
  ].sort((a, b) => new Date(b.quand).getTime() - new Date(a.quand).getTime());

  const signe = (m: any) => (m.sens > 0 ? '+' : m.sens < 0 ? '−' : '');

  return (
    <>
      <PageHeader retour={<Link to="/lots" className="text-officine hover:underline">Lots</Link>} titre="Fiche de lot"
        actions={<>
          <a href={`/api/lots/${l.id_lot}/etiquette.pdf`} target="_blank" rel="noreferrer"><Button>Imprimer l’étiquette</Button></a>
          {qualite && !bloque && <Button onClick={() => ouvrir('statut')}>Changer le statut</Button>}
          {magasin && l.quantite_disponible > 0 && <Button onClick={() => ouvrir('transfert')}>Transférer</Button>}
          {magasin && <Button onClick={() => ouvrir('ajustement')}>Ajuster</Button>}
          {magasin && l.quantite_disponible > 0 && <Button variante="danger" onClick={() => ouvrir('destruction')}>Détruire</Button>}
        </>} />

      <div className="mb-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* L'étiquette, telle qu'elle est collée sur le carton */}
        <div className="lot-tag relative bg-etiquette py-5 pl-10 pr-6 text-etiquette-ink [--notch:18px]">
          <Link to={`/produits/${l.id_produit}`} className="text-[14px] font-medium hover:underline">{l.designation}</Link>
          <div className="font-mono text-[13px] opacity-75">{l.code_produit}</div>
          <div className="mt-3 font-mono text-[34px] font-semibold leading-none tracking-tight sm:text-[40px]">{l.numero_lot}</div>
          <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-[13px] sm:grid-cols-4">
            <div><div className="opacity-65">Péremption</div><strong className={cx(l.jours_avant_peremption <= 0 && 'text-alerte')}>{date(l.date_peremption)}</strong></div>
            <div><div className="opacity-65">Emplacement</div><strong className="font-mono">{l.code_emplacement ?? '—'}</strong></div>
            <div><div className="opacity-65">Fabrication</div><strong>{date(l.date_fabrication)}</strong></div>
            <div><div className="opacity-65">Lot fabricant</div><strong className="font-mono">{l.numero_lot_fabricant ?? '—'}</strong></div>
          </div>
        </div>
        <Panel>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[13px] text-muted">Disponible</div>
              <div className="text-[30px] font-semibold leading-tight tabular-nums">{nombre(l.quantite_disponible)}</div>
              <div className="text-[13px] text-muted">sur {nombre(l.quantite_initiale)} reçus{voitCouts && ` · ${montant(l.prix_achat_unitaire)} l’unité`}</div>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <Statut valeur={l.statut} />
              {l.utilisable ? <Pastille ton="conforme">Vendable</Pastille> : <Pastille ton="alerte">Non vendable</Pastille>}
            </div>
          </div>
          <div className="mt-4 border-t border-line pt-3 text-[13px] text-muted">
            {l.jours_avant_peremption > 0
              ? <>Périme dans <strong className="text-ink">{l.jours_avant_peremption} jours</strong>.</>
              : <span className="font-medium text-alerte">Date de péremption atteinte : le lot ne peut plus être vendu.</span>}
            {' '}Vendu à {t.ventes.length} reprise{t.ventes.length > 1 ? 's' : ''}, {nombre(t.ventes.reduce((a: number, v: any) => a + v.quantite, 0))} unités au total.
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-2">
        <Panel titre="Origine" flush>
          {t.receptions.length === 0 ? <Vide>Lot sans réception enregistrée.</Vide> : (
            <TableWrap><table className="table-tp">
              <thead><tr><th>Réception</th><th>Fournisseur</th><th>Bon de commande</th><th className="num">Reçu</th></tr></thead>
              <tbody>{t.receptions.map((r: any) => (
                <tr key={r.id_reception}>
                  <td><Link to={`/receptions/${r.id_reception}`} className="hover:underline"><Code>{r.reference_reception}</Code></Link><div className="text-[12px] text-muted">{date(r.date_reception)}</div></td>
                  <td>{r.raison_sociale}<div><Code className="text-[11.5px] text-muted">{r.code_fournisseur}</Code></div></td>
                  <td><Link to={`/achats/${r.id_bc}`} className="hover:underline"><Code>{r.reference_bc}</Code></Link></td>
                  <td className="num">{nombre(r.quantite_recue)}{r.quantite_refusee > 0 && <div className="text-[12px] text-alerte">{r.quantite_refusee} refusé(s)</div>}</td>
                </tr>))}
              </tbody></table></TableWrap>
          )}
        </Panel>
        <Panel titre="Destinataires (en cas de rappel)" flush>
          {t.ventes.length === 0 ? <Vide>Aucune unité de ce lot n’a été vendue.</Vide> : (
            <TableWrap><table className="table-tp">
              <thead><tr><th>Vente</th><th>Client</th><th>Statut</th><th className="num">Unités</th></tr></thead>
              <tbody>{t.ventes.map((v: any, i: number) => (
                <tr key={i}>
                  <td><Link to={`/ventes/${v.id_commande}`} className="hover:underline"><Code>{v.reference_commande}</Code></Link><div className="text-[12px] text-muted">{date(v.date_affectation)}</div></td>
                  <td>{v.client || 'Client comptoir'}{v.code_client && <div><Code className="text-[11.5px] text-muted">{v.code_client}</Code></div>}</td>
                  <td><Statut valeur={v.statut} /></td>
                  <td className="num">{nombre(v.quantite)}</td>
                </tr>))}
              </tbody></table></TableWrap>
          )}
        </Panel>
      </div>

      <Panel titre="Historique du lot" className="mt-5">
        <ol className="relative ml-2 border-l border-line">
          {evenements.map((e: any, i: number) => (
            <li key={i} className="relative pb-4 pl-5 last:pb-0">
              <span className={cx('absolute -left-[5px] top-1.5 size-[9px] rounded-full ring-2 ring-surface', e.type === 'journal' ? 'bg-vigilance' : e.m.sens > 0 ? 'bg-conforme' : e.m.sens < 0 ? 'bg-info' : 'bg-faint')} />
              {e.type === 'mvt' ? (
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Statut valeur={e.m.type_mouvement} />
                  <span className="font-semibold tabular-nums">{signe(e.m)}{nombre(e.m.quantite)}</span>
                  <span className="text-[13px]">{e.m.motif}{e.m.type_mouvement === 'TRANSFERT' && ` : ${e.m.emplacement_source ?? '—'} → ${e.m.emplacement_dest}`}</span>
                  <span className="text-[12.5px] text-muted"><Code className="text-muted">{e.m.reference_mouvement}</Code> · {dateHeure(e.m.date_mouvement)} · {e.m.login}</span>
                </div>
              ) : (
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Pastille ton="vigilance">{e.j.action === 'PEREMPTION_AUTOMATIQUE' ? 'Péremption' : 'Statut'}</Pastille>
                  <span className="text-[13px]">
                    {e.j.details?.avant ? <>{e.j.details.avant.toLowerCase()} → <strong>{e.j.details.apres.toLowerCase()}</strong> : {e.j.details.motif}</> : 'Passage automatique au statut périmé'}
                  </span>
                  <span className="text-[12.5px] text-muted">{dateHeure(e.j.date_action)}{e.j.login ? ` · ${e.j.login}` : ''}</span>
                </div>
              )}
            </li>
          ))}
        </ol>
      </Panel>

      <DemandeMotif ouvert={action === 'statut'} onClose={() => setAction(null)} titre={`Changer le statut de ${l.numero_lot}`} action="Changer le statut"
        description="Seuls les lots au statut Disponible et non périmés peuvent être vendus."
        enfants={<Champ label="Nouveau statut">
          <select className="field" value={nouveauStatut} onChange={(e) => setNouveauStatut(e.target.value)}>
            {['DISPONIBLE', 'QUARANTAINE', 'BLOQUÉ', 'RAPPELÉ'].filter((s) => s !== l.statut).map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}
          </select>
        </Champ>}
        onConfirm={async (motif) => { await api.post(`/lots/${l.id_lot}/statut`, { statut: nouveauStatut, motif }); toast('Statut du lot modifié'); recharger(); }} />

      <DemandeMotif ouvert={action === 'ajustement'} onClose={() => setAction(null)} titre={`Ajuster ${l.numero_lot}`} action="Enregistrer l’ajustement"
        description="Un ajustement corrige le stock après inventaire. Il est tracé comme un mouvement et ne modifie pas l’historique."
        enfants={<div className="grid grid-cols-2 gap-3">
          <Champ label="Sens"><select className="field" value={sens} onChange={(e) => setSens(e.target.value as '1' | '-1')}><option value="-1">Retirer (manquant)</option><option value="1">Ajouter (excédent)</option></select></Champ>
          <Champ label="Quantité"><input className="field" type="number" min={1} value={quantite} onChange={(e) => setQuantite(e.target.value)} /></Champ>
        </div>}
        onConfirm={async (motif) => { await api.post(`/lots/${l.id_lot}/ajustement`, { sens: Number(sens), quantite: Number(quantite), motif }); toast('Ajustement enregistré'); recharger(); }} />

      <DemandeMotif ouvert={action === 'destruction'} onClose={() => setAction(null)} titre={`Détruire des unités de ${l.numero_lot}`} action="Enregistrer la destruction" variante="danger"
        description="Pour les unités périmées, abîmées ou rappelées. Le mouvement de destruction reste dans l’historique."
        enfants={<Champ label={`Quantité (max. ${l.quantite_disponible})`}><input className="field" type="number" min={1} max={l.quantite_disponible} value={quantite} onChange={(e) => setQuantite(e.target.value)} /></Champ>}
        onConfirm={async (motif) => { await api.post(`/lots/${l.id_lot}/destruction`, { quantite: Number(quantite), motif }); toast('Destruction enregistrée'); recharger(); }} />

      <DemandeMotif ouvert={action === 'transfert'} onClose={() => setAction(null)} titre={`Transférer ${l.numero_lot}`} action="Transférer le lot"
        description={`Le lot entier (${l.quantite_disponible} unités) change d’emplacement.`}
        enfants={<Champ label="Nouvel emplacement">
          <select className="field font-mono" value={dest} onChange={(e) => setDest(e.target.value)}>
            <option value="">Choisir…</option>
            {emplacements?.filter((e) => e.actif && e.id_emplacement !== l.id_emplacement).map((e) => <option key={e.id_emplacement} value={e.id_emplacement}>{e.code_emplacement}{e.zone ? ` · ${e.zone}` : ''}{e.temperature_controlee ? ' · froid' : ''}</option>)}
          </select>
        </Champ>}
        onConfirm={async (motif) => { await api.post(`/lots/${l.id_lot}/transfert`, { id_emplacement: Number(dest), motif }); toast('Lot transféré'); recharger(); }} />
    </>
  );
}

type TypeMvt = '' | 'ENTRÉE' | 'SORTIE' | 'AJUSTEMENT' | 'RETOUR' | 'DESTRUCTION' | 'TRANSFERT';

export function Mouvements() {
  const [q, setQ] = useState('');
  const [type, setType] = useState<TypeMvt>('');
  const dq = useDebounce(q);
  const { data, erreur } = useApi<any[]>(`/mouvements${qs({ q: dq, type })}`, [dq, type]);
  const nav = useNavigate();
  return (
    <>
      <PageHeader titre="Mouvements de stock" sousTitre="Journal non modifiable : chaque entrée et chaque sortie validée y figure. Les corrections passent par des contre-mouvements." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Recherche valeur={q} onChange={setQ} placeholder="Référence, lot ou produit" />
        <Filtres<TypeMvt> valeur={type} onChange={setType} options={[['', 'Tous'], ['ENTRÉE', 'Entrées'], ['SORTIE', 'Sorties'], ['AJUSTEMENT', 'Ajustements'], ['RETOUR', 'Retours'], ['DESTRUCTION', 'Destructions'], ['TRANSFERT', 'Transferts']]} />
      </div>
      {erreur && <Erreur message={erreur} />}
      <Panel flush>
        {!data ? <Chargement /> : data.length === 0 ? <Vide>Aucun mouvement.</Vide> : (
          <TableWrap><table className="table-tp">
            <thead><tr><th>Référence</th><th>Date</th><th>Type</th><th>Lot</th><th>Produit</th><th className="num">Quantité</th><th>Origine</th><th>Par</th></tr></thead>
            <tbody>{data.map((m) => (
              <tr key={m.id_mouvement} className="cliquable" onClick={() => nav(`/lots/${m.id_lot}`)}>
                <td><Code className="text-muted">{m.reference_mouvement}</Code></td><td className="whitespace-nowrap text-muted">{dateHeure(m.date_mouvement)}</td>
                <td><Statut valeur={m.type_mouvement} /></td><td><LotTag numero={m.numero_lot} compact /></td>
                <td><span className="block max-w-[240px] truncate">{m.designation}</span></td>
                <td className={cx('num font-medium', m.sens > 0 && 'text-conforme')}>{m.sens > 0 ? '+' : m.sens < 0 ? '−' : ''}{nombre(m.quantite)}</td>
                <td>{m.reference_commande ? <Code>{m.reference_commande}</Code> : m.reference_reception ? <Code>{m.reference_reception}</Code> : <span className="block max-w-[200px] truncate text-[13px] text-muted">{m.motif ?? '—'}</span>}</td>
                <td className="text-muted">{m.login}</td>
              </tr>))}
            </tbody></table></TableWrap>
        )}
      </Panel>
    </>
  );
}
