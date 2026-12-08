import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { useApi, useDebounce } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { date, dateHeure, montant, nombre } from '../lib/format';
import {
  Button, Champ, Chargement, Code, Definition, DemandeMotif, Erreur, Filtres, PageHeader, Panel, Recherche, Statut, TableWrap, Vide, useToast, cx,
} from '../components/ui';

type FiltreStatut = '' | 'BROUILLON' | 'VALIDÉ' | 'PARTIELLEMENT_REÇU' | 'REÇU';

export function Achats() {
  const [q, setQ] = useState('');
  const [statut, setStatut] = useState<FiltreStatut>('');
  const dq = useDebounce(q);
  const { data, erreur } = useApi<any[]>(`/achats${qs({ q: dq, statut })}`, [dq, statut]);
  const { peut } = useAuth();
  const nav = useNavigate();
  return (
    <>
      <PageHeader titre="Bons de commande" sousTitre="Commandes passées aux fournisseurs, de la saisie à la réception"
        actions={peut('RESPONSABLE_ACHATS') && <Button variante="primaire" onClick={() => nav('/achats/nouveau')}>Nouveau bon de commande</Button>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Recherche valeur={q} onChange={setQ} placeholder="Référence ou fournisseur" />
        <Filtres<FiltreStatut> valeur={statut} onChange={setStatut} options={[['', 'Tous'], ['BROUILLON', 'Brouillons'], ['VALIDÉ', 'À réceptionner'], ['PARTIELLEMENT_REÇU', 'Reçus en partie'], ['REÇU', 'Reçus']]} />
      </div>
      {erreur && <Erreur message={erreur} />}
      <Panel flush>
        {!data ? <Chargement /> : data.length === 0 ? <Vide>Aucun bon de commande.</Vide> : (
          <TableWrap><table className="table-tp">
            <thead><tr><th>Référence</th><th>Fournisseur</th><th>Date</th><th>Livraison prévue</th><th className="num">Lignes</th><th>Statut</th><th className="num">Montant</th></tr></thead>
            <tbody>{data.map((b) => (
              <tr key={b.id_bc} className="cliquable" onClick={() => nav(`/achats/${b.id_bc}`)}>
                <td><Code>{b.reference_bc}</Code></td><td>{b.raison_sociale}</td><td className="text-muted">{date(b.date_bc)}</td>
                <td className="text-muted">{date(b.date_livraison_prevue)}</td><td className="num">{b.nb_lignes}</td><td><Statut valeur={b.statut} /></td><td className="num">{montant(b.montant_total)}</td>
              </tr>))}
            </tbody></table></TableWrap>
        )}
      </Panel>
    </>
  );
}

interface Ligne { id_produit: string; quantite_commandee: string; prix_achat: string; remise: string }

export function AchatForm() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const { data: fournisseurs } = useApi<any[]>('/fournisseurs');
  const { data: produits } = useApi<any[]>('/produits?actif=true');
  const { data: existant } = useApi(id ? `/achats/${id}` : null, [id]);
  const [idF, setIdF] = useState(sp.get('fournisseur') ?? '');
  const [livraison, setLivraison] = useState('');
  const [lignes, setLignes] = useState<Ligne[]>([{ id_produit: '', quantite_commandee: '', prix_achat: '', remise: '' }]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const { data: fournisseur } = useApi(idF ? `/fournisseurs/${idF}` : null, [idF]);

  useEffect(() => {
    if (!existant) return;
    setIdF(String(existant.id_fournisseur));
    setLivraison(existant.date_livraison_prevue ?? '');
    setLignes(existant.lignes.map((l: any) => ({ id_produit: String(l.id_produit), quantite_commandee: String(l.quantite_commandee), prix_achat: String(l.prix_achat), remise: l.remise ? String(l.remise) : '' })));
  }, [existant]);

  const prixRef = useMemo(() => new Map<string, number>((fournisseur?.produits ?? []).map((p: any) => [String(p.id_produit), p.prix_achat_reference])), [fournisseur]);
  const maj = (i: number, k: keyof Ligne, v: string) => setLignes((ls) => ls.map((l, j) => {
    if (j !== i) return l;
    const n = { ...l, [k]: v };
    if (k === 'id_produit' && !l.prix_achat && prixRef.get(v) != null) n.prix_achat = String(prixRef.get(v));
    return n;
  }));
  const totalLigne = (l: Ligne) => Math.max(0, Number(l.quantite_commandee || 0) * Number(l.prix_achat || 0) - Number(l.remise || 0));
  const total = lignes.reduce((a, l) => a + totalLigne(l), 0);
  const proposes = produits?.filter((p) => prixRef.has(String(p.id_produit))) ?? [];
  const autres = produits?.filter((p) => !prixRef.has(String(p.id_produit))) ?? [];

  const enregistrer = async () => {
    setEnvoi(true); setErreur(null);
    const body = {
      id_fournisseur: Number(idF), date_livraison_prevue: livraison || null,
      lignes: lignes.filter((l) => l.id_produit).map((l) => ({ id_produit: Number(l.id_produit), quantite_commandee: Number(l.quantite_commandee), prix_achat: l.prix_achat === '' ? null : Number(l.prix_achat), remise: Number(l.remise || 0) })),
    };
    try {
      const r = id ? await api.put(`/achats/${id}`, body) : await api.post('/achats', body);
      toast(id ? 'Bon de commande enregistré' : `Bon de commande ${r.reference_bc} créé`);
      nav(`/achats/${r.id_bc}`);
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };

  return (
    <>
      <PageHeader retour={<Link to="/achats" className="text-officine hover:underline">Bons de commande</Link>} titre={id ? `Modifier ${existant?.reference_bc ?? ''}` : 'Nouveau bon de commande'}
        sousTitre="La référence ACH-AAAA-NNNN est attribuée à l’enregistrement." />
      <Panel className="mb-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Champ label="Fournisseur" className="sm:col-span-2">
            <select className="field" value={idF} onChange={(e) => setIdF(e.target.value)}>
              <option value="">Choisir…</option>
              {fournisseurs?.filter((f) => f.actif).map((f) => <option key={f.id_fournisseur} value={f.id_fournisseur}>{f.code_fournisseur} · {f.raison_sociale}</option>)}
            </select>
          </Champ>
          <Champ label="Livraison prévue" aide={fournisseur?.delai_livraison_jours != null ? `Délai habituel : ${fournisseur.delai_livraison_jours} jours` : undefined}>
            <input className="field" type="date" value={livraison} onChange={(e) => setLivraison(e.target.value)} />
          </Champ>
        </div>
      </Panel>
      <Panel titre="Lignes" flush>
        <TableWrap><table className="table-tp">
          <thead><tr><th className="min-w-[280px]">Produit</th><th className="num w-28">Quantité</th><th className="num w-36">Prix d’achat</th><th className="num w-32">Remise</th><th className="num w-36">Montant</th><th className="w-10" /></tr></thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr key={i}>
                <td>
                  <select className="field" value={l.id_produit} onChange={(e) => maj(i, 'id_produit', e.target.value)} disabled={!idF} aria-label="Produit">
                    <option value="">{idF ? 'Choisir un produit…' : 'Choisissez d’abord le fournisseur'}</option>
                    {proposes.length > 0 && <optgroup label="Proposés par ce fournisseur">{proposes.map((p) => <option key={p.id_produit} value={p.id_produit}>{p.code_produit} · {p.designation}</option>)}</optgroup>}
                    <optgroup label="Autres produits">{autres.map((p) => <option key={p.id_produit} value={p.id_produit}>{p.code_produit} · {p.designation}</option>)}</optgroup>
                  </select>
                </td>
                <td><input className="field text-right" type="number" min={1} value={l.quantite_commandee} onChange={(e) => maj(i, 'quantite_commandee', e.target.value)} aria-label="Quantité" /></td>
                <td><input className="field text-right" type="number" min={0} step="0.01" value={l.prix_achat} onChange={(e) => maj(i, 'prix_achat', e.target.value)} aria-label="Prix d'achat" /></td>
                <td><input className="field text-right" type="number" min={0} step="0.01" value={l.remise} onChange={(e) => maj(i, 'remise', e.target.value)} aria-label="Remise" /></td>
                <td className="num font-medium">{montant(totalLigne(l))}</td>
                <td><button className="rounded p-1 text-muted hover:bg-sunken hover:text-alerte" aria-label="Retirer la ligne" onClick={() => setLignes(lignes.filter((_, j) => j !== i))} disabled={lignes.length === 1}>×</button></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={4} className="!border-0"><Button petit variante="discret" onClick={() => setLignes([...lignes, { id_produit: '', quantite_commandee: '', prix_achat: '', remise: '' }])}>Ajouter une ligne</Button></td>
            <td className="num !border-0 text-[16px] font-semibold">{montant(total)}</td><td className="!border-0" /></tr></tfoot>
        </table></TableWrap>
      </Panel>
      {erreur && <div className="mt-4"><Erreur message={erreur} /></div>}
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={() => nav(-1)}>Annuler</Button>
        <Button variante="primaire" chargement={envoi} onClick={enregistrer} disabled={!idF}>{id ? 'Enregistrer' : 'Enregistrer le brouillon'}</Button>
      </div>
    </>
  );
}

export function AchatDetail() {
  const { id } = useParams();
  const { data: b, erreur, recharger } = useApi(`/achats/${id}`, [id]);
  const [annulation, setAnnulation] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const { peut } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  if (erreur) return <Erreur message={erreur} />;
  if (!b) return <Chargement />;
  const valider = async () => {
    setEnvoi(true);
    try { await api.post(`/achats/${b.id_bc}/valider`); toast(`${b.reference_bc} validé`); recharger(); } catch (e: any) { toast(e.message, 'erreur'); } finally { setEnvoi(false); }
  };
  const recevable = ['VALIDÉ', 'PARTIELLEMENT_REÇU'].includes(b.statut);
  const totalCmd = b.lignes.reduce((a: number, l: any) => a + l.quantite_commandee, 0);
  const totalRecu = b.lignes.reduce((a: number, l: any) => a + l.quantite_recue, 0);

  return (
    <>
      <PageHeader retour={<Link to="/achats" className="text-officine hover:underline">Bons de commande</Link>}
        titre={<span className="flex items-center gap-3"><Code className="text-[22px] font-semibold">{b.reference_bc}</Code><Statut valeur={b.statut} /></span>}
        sousTitre={<Link to={`/fournisseurs/${b.id_fournisseur}`} className="hover:underline">{b.raison_sociale}</Link>}
        actions={<>
          {['BROUILLON', 'VALIDÉ'].includes(b.statut) && peut('RESPONSABLE_ACHATS', 'RESPONSABLE') && <Button variante="danger" onClick={() => setAnnulation(true)}>Annuler le bon</Button>}
          {b.statut === 'BROUILLON' && peut('RESPONSABLE_ACHATS') && <Button onClick={() => nav(`/achats/${b.id_bc}/modifier`)}>Modifier</Button>}
          {b.statut === 'BROUILLON' && peut('RESPONSABLE_ACHATS', 'RESPONSABLE') && <Button variante="primaire" chargement={envoi} onClick={valider}>Valider le bon</Button>}
          {recevable && peut('MAGASINIER') && <Button variante="primaire" onClick={() => nav(`/receptions/nouvelle?bc=${b.id_bc}`)}>Réceptionner</Button>}
        </>} />
      <div className="mb-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Panel titre="Informations">
          <Definition items={[
            ['Fournisseur', <><Code>{b.code_fournisseur}</Code> {b.raison_sociale}</>], ['Créé le', dateHeure(b.date_bc)], ['Par', b.createur],
            ['Validé le', b.date_validation ? `${dateHeure(b.date_validation)} par ${b.validateur}` : 'Non validé'], ['Livraison prévue', date(b.date_livraison_prevue)],
            ['Montant', <strong>{montant(b.montant_total)}</strong>], ['Réception', `${nombre(totalRecu)} / ${nombre(totalCmd)} unités`],
          ]} />
        </Panel>
        <Panel titre="Réceptions" flush>
          {b.receptions.length === 0 ? <Vide>{recevable ? 'Rien n’a encore été reçu pour ce bon.' : b.statut === 'BROUILLON' ? 'Validez le bon pour pouvoir le réceptionner.' : 'Aucune réception.'}</Vide> : (
            <TableWrap><table className="table-tp">
              <thead><tr><th>Référence</th><th>Date</th><th>Bon de livraison</th></tr></thead>
              <tbody>{b.receptions.map((r: any) => (
                <tr key={r.id_reception} className="cliquable" onClick={() => nav(`/receptions/${r.id_reception}`)}>
                  <td><Code>{r.reference_reception}</Code></td><td className="text-muted">{dateHeure(r.date_reception)}</td><td><Code className="text-muted">{r.numero_bl ?? '—'}</Code></td>
                </tr>))}
              </tbody></table></TableWrap>
          )}
        </Panel>
      </div>
      <Panel titre="Lignes commandées" flush>
        <TableWrap><table className="table-tp">
          <thead><tr><th>Code</th><th>Produit</th><th className="num">Commandé</th><th>Reçu</th><th className="num">Refusé</th><th className="num">Prix d’achat</th><th className="num">Remise</th><th className="num">Montant</th></tr></thead>
          <tbody>{b.lignes.map((l: any) => {
            const pct = Math.min(100, (l.quantite_recue / l.quantite_commandee) * 100);
            return (
              <tr key={l.id_ligne_bc}>
                <td><Code>{l.code_produit}</Code></td><td>{l.designation}</td><td className="num">{nombre(l.quantite_commandee)}</td>
                <td><span className="inline-flex items-center gap-2"><span className="h-1.5 w-16 rounded-full bg-sunken"><span className={cx('block h-full rounded-full', pct >= 100 ? 'bg-conforme' : 'bg-vigilance')} style={{ width: `${pct}%` }} /></span><span className="tabular-nums">{nombre(l.quantite_recue)}</span></span></td>
                <td className={cx('num', l.quantite_refusee > 0 && 'text-alerte')}>{l.quantite_refusee || '—'}</td>
                <td className="num">{montant(l.prix_achat)}</td><td className="num text-muted">{l.remise ? montant(l.remise) : '—'}</td><td className="num font-medium">{montant(l.montant_ligne)}</td>
              </tr>
            );
          })}</tbody>
        </table></TableWrap>
      </Panel>
      <DemandeMotif ouvert={annulation} onClose={() => setAnnulation(false)} titre={`Annuler ${b.reference_bc}`} action="Annuler le bon" variante="danger"
        description="Le bon reste dans l’historique avec le statut Annulé. Sa référence ne sera jamais réutilisée."
        onConfirm={async (motif) => { await api.post(`/achats/${b.id_bc}/annuler`, { motif }); toast('Bon de commande annulé'); recharger(); }} />
    </>
  );
}
