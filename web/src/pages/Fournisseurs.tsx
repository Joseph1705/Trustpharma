import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { useApi, useDebounce } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { date, montant } from '../lib/format';
import { Button, Champ, Chargement, Code, Definition, Erreur, Modal, PageHeader, Panel, Pastille, Recherche, Statut, TableWrap, Vide, useToast, cx } from '../components/ui';

export function Fournisseurs() {
  const [q, setQ] = useState('');
  const dq = useDebounce(q);
  const { data, erreur, recharger } = useApi<any[]>(`/fournisseurs${qs({ q: dq })}`, [dq]);
  const [creation, setCreation] = useState(false);
  const { peut } = useAuth();
  const nav = useNavigate();
  return (
    <>
      <PageHeader titre="Fournisseurs" sousTitre="Laboratoires, importateurs et distributeurs qui approvisionnent l’entrepôt"
        actions={peut('RESPONSABLE_ACHATS') && <Button variante="primaire" onClick={() => setCreation(true)}>Nouveau fournisseur</Button>} />
      <div className="mb-3"><Recherche valeur={q} onChange={setQ} placeholder="Code ou raison sociale" /></div>
      {erreur && <Erreur message={erreur} />}
      <Panel flush>
        {!data ? <Chargement /> : data.length === 0 ? <Vide>Aucun fournisseur.</Vide> : (
          <TableWrap>
            <table className="table-tp">
              <thead><tr><th>Code</th><th>Raison sociale</th><th>Contact</th><th className="num">Délai</th><th className="num">Produits</th><th className="num">Commandes en cours</th></tr></thead>
              <tbody>
                {data.map((f) => (
                  <tr key={f.id_fournisseur} className={cx('cliquable', !f.actif && 'opacity-55')} onClick={() => nav(`/fournisseurs/${f.id_fournisseur}`)}>
                    <td><Code>{f.code_fournisseur}</Code></td>
                    <td>{f.raison_sociale} {!f.actif && <Pastille>Désactivé</Pastille>}</td>
                    <td className="text-muted">{[f.contact, f.telephone].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="num">{f.delai_livraison_jours != null ? `${f.delai_livraison_jours} j` : '—'}</td>
                    <td className="num">{f.nb_produits}</td>
                    <td className="num">{f.commandes_en_cours || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Panel>
      <FournisseurForm ouvert={creation} onClose={() => setCreation(false)} onSaved={(f) => { recharger(); nav(`/fournisseurs/${f.id_fournisseur}`); }} />
    </>
  );
}

function FournisseurForm({ ouvert, onClose, onSaved, fournisseur }: { ouvert: boolean; onClose: () => void; onSaved: (f: any) => void; fournisseur?: any }) {
  const vide = { raison_sociale: '', segment_nom: '', contact: '', email: '', telephone: '', adresse: '', delai_livraison_jours: '', actif: true };
  const [f, setF] = useState<any>(vide);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const toast = useToast();
  useEffect(() => { if (ouvert) { setErreur(null); setF(fournisseur ? { ...vide, ...Object.fromEntries(Object.entries(fournisseur).map(([k, v]) => [k, v ?? ''])) } : vide); } }, [ouvert]); // eslint-disable-line
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const seg = (f.segment_nom || f.raison_sociale).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4).padEnd(4, 'X');
  const enregistrer = async () => {
    setEnvoi(true); setErreur(null);
    const body = { raison_sociale: f.raison_sociale, contact: f.contact || null, email: f.email || null, telephone: f.telephone || null, adresse: f.adresse || null,
      delai_livraison_jours: f.delai_livraison_jours === '' ? null : Number(f.delai_livraison_jours) };
    try {
      const r = fournisseur ? await api.put(`/fournisseurs/${fournisseur.id_fournisseur}`, { ...body, actif: f.actif }) : await api.post('/fournisseurs', { ...body, segment_nom: f.segment_nom || null });
      toast(fournisseur ? 'Fournisseur enregistré' : `Fournisseur créé : ${r.code_fournisseur}`);
      onSaved(r); onClose();
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };
  return (
    <Modal titre={fournisseur ? `Modifier ${fournisseur.code_fournisseur}` : 'Nouveau fournisseur'} ouvert={ouvert} onClose={onClose}
      pied={<><Button onClick={onClose}>Annuler</Button><Button variante="primaire" chargement={envoi} onClick={enregistrer}>{fournisseur ? 'Enregistrer' : 'Créer le fournisseur'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ label="Raison sociale" className="sm:col-span-2"><input className="field" value={f.raison_sociale} onChange={set('raison_sociale')} /></Champ>
        {!fournisseur && <>
          <Champ label="Segment du code (facultatif)" aide="4 lettres ; par défaut, les 4 premières du nom"><input className="field font-mono uppercase" maxLength={4} value={f.segment_nom} onChange={set('segment_nom')} /></Champ>
          <div className="flex flex-col justify-end"><div className="rounded-md border border-dashed border-line-strong bg-paper px-3 py-2 text-[12px] text-muted">Code attribué<br /><Code className="text-[14px] font-semibold">{f.raison_sociale ? `FOU-${seg}-NN` : '—'}</Code></div></div>
        </>}
        <Champ label="Contact"><input className="field" value={f.contact} onChange={set('contact')} /></Champ>
        <Champ label="Téléphone"><input className="field" value={f.telephone} onChange={set('telephone')} /></Champ>
        <Champ label="E-mail"><input className="field" type="email" value={f.email} onChange={set('email')} /></Champ>
        <Champ label="Délai de livraison (jours)"><input className="field" type="number" min={0} value={f.delai_livraison_jours} onChange={set('delai_livraison_jours')} /></Champ>
        <Champ label="Adresse" className="sm:col-span-2"><textarea className="field" rows={2} value={f.adresse} onChange={set('adresse')} /></Champ>
        {fournisseur && <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-officine" checked={f.actif} onChange={(e) => setF({ ...f, actif: e.target.checked })} /> Fournisseur actif</label>}
      </div>
      {erreur && <div className="mt-4"><Erreur message={erreur} /></div>}
    </Modal>
  );
}

export function FournisseurDetail() {
  const { id } = useParams();
  const { data: f, erreur, recharger } = useApi(`/fournisseurs/${id}`, [id]);
  const { data: produits } = useApi<any[]>('/produits?actif=true');
  const [edition, setEdition] = useState(false);
  const [assoc, setAssoc] = useState<{ id_produit: string; prix: string; ref: string } | null>(null);
  const { peut } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  if (erreur) return <Erreur message={erreur} />;
  if (!f) return <Chargement />;
  const gestion = peut('RESPONSABLE_ACHATS');

  const associer = async () => {
    if (!assoc?.id_produit) return;
    try {
      await api.put(`/fournisseurs/${f.id_fournisseur}/produits/${assoc.id_produit}`, { prix_achat_reference: assoc.prix === '' ? null : Number(assoc.prix), reference_fournisseur: assoc.ref || null });
      toast('Produit associé'); setAssoc(null); recharger();
    } catch (e: any) { toast(e.message, 'erreur'); }
  };
  const retirer = async (idp: number) => {
    await api.del(`/fournisseurs/${f.id_fournisseur}/produits/${idp}`); toast('Association retirée'); recharger();
  };

  return (
    <>
      <PageHeader retour={<Link to="/fournisseurs" className="text-officine hover:underline">Fournisseurs</Link>} titre={f.raison_sociale}
        sousTitre={<span className="flex items-center gap-2"><Code>{f.code_fournisseur}</Code>{!f.actif && <Pastille>Désactivé</Pastille>}</span>}
        actions={<>
          {gestion && <Button onClick={() => setEdition(true)}>Modifier</Button>}
          {gestion && f.actif && <Button variante="primaire" onClick={() => nav(`/achats/nouveau?fournisseur=${f.id_fournisseur}`)}>Nouveau bon de commande</Button>}
        </>} />
      <div className="mb-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Panel titre="Coordonnées">
          <Definition items={[['Contact', f.contact], ['Téléphone', f.telephone], ['E-mail', f.email], ['Adresse', f.adresse], ['Délai habituel', f.delai_livraison_jours != null ? `${f.delai_livraison_jours} jours` : null], ['Créé le', date(f.date_creation)]]} />
        </Panel>
        <Panel titre="Derniers bons de commande" flush>
          {f.commandes.length === 0 ? <Vide>Aucun bon de commande.</Vide> : (
            <TableWrap><table className="table-tp">
              <thead><tr><th>Référence</th><th>Date</th><th>Statut</th><th className="num">Montant</th></tr></thead>
              <tbody>{f.commandes.map((c: any) => (
                <tr key={c.id_bc} className="cliquable" onClick={() => nav(`/achats/${c.id_bc}`)}>
                  <td><Code>{c.reference_bc}</Code></td><td className="text-muted">{date(c.date_bc)}</td><td><Statut valeur={c.statut} /></td><td className="num">{montant(c.montant_total)}</td>
                </tr>))}
              </tbody></table></TableWrap>
          )}
        </Panel>
      </div>
      <Panel titre={`Produits proposés (${f.produits.length})`} flush actions={gestion && <Button petit onClick={() => setAssoc({ id_produit: '', prix: '', ref: '' })}>Associer un produit</Button>}>
        {f.produits.length === 0 ? <Vide>Aucun produit associé à ce fournisseur.</Vide> : (
          <TableWrap><table className="table-tp">
            <thead><tr><th>Code</th><th>Produit</th><th>Référence fournisseur</th><th className="num">Prix d’achat de référence</th>{gestion && <th />}</tr></thead>
            <tbody>{f.produits.map((p: any) => (
              <tr key={p.id_produit}>
                <td><Link to={`/produits/${p.id_produit}`} className="hover:underline"><Code>{p.code_produit}</Code></Link></td><td>{p.designation}</td>
                <td><Code className="text-muted">{p.reference_fournisseur ?? '—'}</Code></td><td className="num">{montant(p.prix_achat_reference)}</td>
                {gestion && <td className="num"><Button petit variante="discret" onClick={() => retirer(p.id_produit)}>Retirer</Button></td>}
              </tr>))}
            </tbody></table></TableWrap>
        )}
      </Panel>
      <FournisseurForm ouvert={edition} onClose={() => setEdition(false)} onSaved={() => recharger()} fournisseur={f} />
      <Modal titre="Associer un produit" ouvert={!!assoc} onClose={() => setAssoc(null)} pied={<><Button onClick={() => setAssoc(null)}>Annuler</Button><Button variante="primaire" onClick={associer}>Associer</Button></>}>
        {assoc && <div className="flex flex-col gap-4">
          <Champ label="Produit">
            <select className="field" value={assoc.id_produit} onChange={(e) => setAssoc({ ...assoc, id_produit: e.target.value })}>
              <option value="">Choisir…</option>
              {produits?.map((p) => <option key={p.id_produit} value={p.id_produit}>{p.code_produit} · {p.designation}</option>)}
            </select>
          </Champ>
          <Champ label="Prix d’achat de référence"><input className="field" type="number" min={0} step="0.01" value={assoc.prix} onChange={(e) => setAssoc({ ...assoc, prix: e.target.value })} /></Champ>
          <Champ label="Référence chez le fournisseur"><input className="field" value={assoc.ref} onChange={(e) => setAssoc({ ...assoc, ref: e.target.value })} /></Champ>
        </div>}
      </Modal>
    </>
  );
}
