import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { useApi } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { dateHeure, montant, nombre } from '../lib/format';
import {
  Button, Champ, Chargement, Code, Definition, Erreur, Filtres, LotTag, Modal, PageHeader, Panel, Statut, TableWrap, Vide, useToast,
} from '../components/ui';

export const MOTIFS: Record<string, string> = {
  ERREUR_PRÉPARATION: 'Erreur de préparation',
  PRODUIT_ENDOMMAGÉ: 'Produit endommagé à la livraison',
  RAPPEL_LOT: 'Rappel de lot',
};

// ---------------------------------------------------------------- Livraisons

type FiltreLiv = '' | 'EN_PRÉPARATION' | 'EXPÉDIÉE' | 'ÉCHEC' | 'LIVRÉE';

export function Livraisons() {
  const [statut, setStatut] = useState<FiltreLiv>('');
  const { data, erreur } = useApi<any[]>(`/livraisons${qs({ statut })}`, [statut]);
  const nav = useNavigate();
  return (
    <>
      <PageHeader titre="Livraisons" sousTitre="Créées depuis une vente validée ; le client remet son code de confirmation au livreur" />
      <div className="mb-3"><Filtres<FiltreLiv> valeur={statut} onChange={setStatut}
        options={[['', 'En cours'], ['EN_PRÉPARATION', 'En préparation'], ['EXPÉDIÉE', 'Expédiées'], ['ÉCHEC', 'Échecs'], ['LIVRÉE', 'Livrées']]} /></div>
      {erreur && <Erreur message={erreur} />}
      <Panel flush>
        {!data ? <Chargement /> : data.length === 0 ? <Vide>Aucune livraison.</Vide> : (
          <TableWrap><table className="table-tp">
            <thead><tr><th>Livraison</th><th>Vente</th><th>Client</th><th>Adresse</th><th>Livreur</th><th>Statut</th><th>Mise à jour</th></tr></thead>
            <tbody>{data.map((l) => (
              <tr key={l.id_livraison} className="cliquable" onClick={() => nav(`/ventes/${l.id_commande}`)}>
                <td><Code>{l.reference}</Code></td><td><Code className="text-muted">{l.reference_commande}</Code></td>
                <td><span className="block max-w-[200px] truncate">{l.client}</span></td>
                <td><span className="block max-w-[240px] truncate text-[13px] text-muted">{l.adresse}</span></td>
                <td className="text-[13px]">{l.livreur ?? '—'}</td><td><Statut valeur={l.statut} /></td>
                <td className="whitespace-nowrap text-[13px] text-muted">{dateHeure(l.date_livraison ?? l.date_expedition ?? l.date_creation)}</td>
              </tr>
            ))}</tbody>
          </table></TableWrap>
        )}
      </Panel>
    </>
  );
}

/** Panneau « Livraison » de la fiche vente. */
export function PanneauLivraison({ vente, onChange }: { vente: any; onChange: () => void }) {
  const { peut } = useAuth();
  const toast = useToast();
  const [action, setAction] = useState<null | 'EXPÉDIÉE' | 'LIVRÉE' | 'ÉCHEC'>(null);
  const [envoi, setEnvoi] = useState(false);
  const l = vente.livraison;
  const livrable = ['VALIDÉE', 'PARTIELLEMENT_PAYÉE', 'PAYÉE'].includes(vente.statut);
  const agir = peut('VENDEUR', 'MAGASINIER');
  if (!l && !livrable) return null;
  const creer = async () => {
    setEnvoi(true);
    try { const r = await api.post(`/ventes/${vente.id_commande}/livraison`, {}); toast(`Livraison ${r.reference} créée`); onChange(); }
    catch (e: any) { toast(e.message, 'erreur'); } finally { setEnvoi(false); }
  };
  return (
    <Panel titre="Livraison" className="mb-5" actions={l && <Statut valeur={l.statut} />}>
      {!l ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] text-muted">Pas encore de livraison. L’adresse est reprise de la commande ou de la fiche client.</p>
          {agir && <Button variante="primaire" chargement={envoi} onClick={creer}>Préparer la livraison</Button>}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <Definition items={[['Référence', <Code>{l.reference}</Code>], ['Adresse', <span className="whitespace-pre-line">{l.adresse}</span>],
              ['Téléphone', l.telephone], ['Livreur', l.livreur], ['Reçu par', l.receptionnaire]]} />
            {agir && l.statut !== 'LIVRÉE' && (
              <div className="mt-3 flex flex-wrap gap-2">
                {['EN_PRÉPARATION', 'ÉCHEC'].includes(l.statut) && <Button variante="primaire" onClick={() => setAction('EXPÉDIÉE')}>{l.statut === 'ÉCHEC' ? 'Nouvelle tentative' : 'Remettre au livreur'}</Button>}
                {l.statut === 'EXPÉDIÉE' && <Button variante="primaire" onClick={() => setAction('LIVRÉE')}>Confirmer la remise</Button>}
                {l.statut === 'EXPÉDIÉE' && <Button variante="danger" onClick={() => setAction('ÉCHEC')}>Signaler un échec</Button>}
              </div>
            )}
          </div>
          <ol className="relative border-l border-line pl-4 text-[13px]">
            {l.evenements.map((e: any, i: number) => (
              <li key={i} className="mb-3 last:mb-0">
                <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-officine" />
                <div className="flex items-center gap-2"><Statut valeur={e.statut} /><span className="text-muted">{dateHeure(e.date_evenement)}</span></div>
                {e.commentaire && <div className="mt-0.5">{e.commentaire}</div>}
                <div className="text-[12px] text-muted">{e.par}</div>
              </li>
            ))}
          </ol>
        </div>
      )}
      {l && <ActionLivraison action={action} vente={vente} onClose={() => setAction(null)} onDone={onChange} />}
    </Panel>
  );
}

function ActionLivraison({ action, vente, onClose, onDone }: { action: null | 'EXPÉDIÉE' | 'LIVRÉE' | 'ÉCHEC'; vente: any; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ livreur: '', code: '', receptionnaire: '', commentaire: '' });
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const toast = useToast();
  useEffect(() => { if (action) { setF({ livreur: vente.livraison?.livreur ?? '', code: '', receptionnaire: '', commentaire: '' }); setErreur(null); } }, [action, vente.livraison?.livreur]);
  const titres = { EXPÉDIÉE: 'Remettre au livreur', LIVRÉE: 'Confirmer la remise au client', ÉCHEC: 'Signaler un échec de livraison' };
  const envoyer = async () => {
    setEnvoi(true); setErreur(null);
    try {
      await api.post(`/ventes/${vente.id_commande}/livraison/statut`, { statut: action, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
      toast('Livraison mise à jour'); onDone(); onClose();
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal titre={action ? titres[action] : ''} ouvert={!!action} onClose={onClose}
      pied={<><Button onClick={onClose}>Retour</Button><Button variante={action === 'ÉCHEC' ? 'danger' : 'primaire'} chargement={envoi} onClick={envoyer}>Enregistrer</Button></>}>
      <div className="flex flex-col gap-4">
        {action === 'EXPÉDIÉE' && <Champ label="Livreur"><input className="field" value={f.livreur} onChange={set('livreur')} autoFocus /></Champ>}
        {action === 'LIVRÉE' && <>
          <Champ label="Code de confirmation" aide="Le client le lit dans son compte sur la boutique : c’est la preuve de livraison.">
            <input className="field font-mono text-[18px] tracking-[0.3em]" inputMode="numeric" maxLength={6} value={f.code} onChange={set('code')} autoFocus />
          </Champ>
          <Champ label="Reçu par"><input className="field" value={f.receptionnaire} onChange={set('receptionnaire')} /></Champ>
        </>}
        {action === 'ÉCHEC' && <Champ label="Cause"><textarea className="field" rows={3} value={f.commentaire} onChange={set('commentaire')} placeholder="Client absent, adresse introuvable…" autoFocus /></Champ>}
        {erreur && <Erreur message={erreur} />}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Réclamations

type FiltreRcl = '' | 'OUVERTE' | 'ACCEPTÉE' | 'REFUSÉE';

export function Reclamations() {
  const [statut, setStatut] = useState<FiltreRcl>('OUVERTE');
  const { data, erreur } = useApi<any[]>(`/reclamations${qs({ statut })}`, [statut]);
  const nav = useNavigate();
  return (
    <>
      <PageHeader titre="Réclamations et retours" sousTitre="Trois motifs recevables ; un retour accepté donne un avoir et les unités vont en quarantaine" />
      <div className="mb-3"><Filtres<FiltreRcl> valeur={statut} onChange={setStatut}
        options={[['OUVERTE', 'À traiter'], ['ACCEPTÉE', 'Acceptées'], ['REFUSÉE', 'Refusées'], ['', 'Toutes']]} /></div>
      {erreur && <Erreur message={erreur} />}
      <Panel flush>
        {!data ? <Chargement /> : data.length === 0 ? <Vide>Aucune réclamation.</Vide> : (
          <TableWrap><table className="table-tp">
            <thead><tr><th>Réclamation</th><th>Date</th><th>Client</th><th>Vente</th><th>Motif</th><th>Statut</th><th className="num">Avoir</th></tr></thead>
            <tbody>{data.map((r) => (
              <tr key={r.id_reclamation} className="cliquable" onClick={() => nav(`/reclamations/${r.id_reclamation}`)}>
                <td><Code>{r.reference}</Code></td><td className="whitespace-nowrap text-muted">{dateHeure(r.date_creation)}</td>
                <td><span className="block max-w-[200px] truncate">{r.client}</span></td><td><Code className="text-muted">{r.reference_commande}</Code></td>
                <td className="text-[13px]">{MOTIFS[r.motif]}</td><td><Statut valeur={r.statut} /></td>
                <td className="num">{r.montant_avoir != null ? montant(r.montant_avoir) : '—'}</td>
              </tr>
            ))}</tbody>
          </table></TableWrap>
        )}
      </Panel>
    </>
  );
}

export function ReclamationDetail() {
  const { id } = useParams();
  const { data: r, erreur, recharger } = useApi(`/reclamations/${id}`, [id]);
  const { peut } = useAuth();
  const toast = useToast();
  const [decision, setDecision] = useState<null | 'ACCEPTÉE' | 'REFUSÉE'>(null);
  const [reponse, setReponse] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  if (erreur) return <Erreur message={erreur} />;
  if (!r) return <Chargement />;
  const valeur = r.lignes.reduce((s: number, l: any) => s + (l.montant_ligne * l.quantite) / l.quantite_commandee, 0);
  const traiter = async () => {
    if (!reponse.trim()) return setErr('Rédigez la réponse transmise au client.');
    setEnvoi(true); setErr(null);
    try { await api.post(`/reclamations/${r.id_reclamation}/traiter`, { decision, reponse: reponse.trim() }); toast('Réclamation traitée'); setDecision(null); recharger(); }
    catch (e: any) { setErr(e.message); } finally { setEnvoi(false); }
  };
  return (
    <>
      <PageHeader retour={<Link to="/reclamations" className="text-officine hover:underline">Réclamations</Link>}
        titre={<span className="flex items-center gap-3"><Code className="text-[22px] font-semibold">{r.reference}</Code><Statut valeur={r.statut} /></span>}
        sousTitre={<>{r.client} · vente <Link to={`/ventes/${r.id_commande}`} className="hover:underline"><Code>{r.reference_commande}</Code></Link></>}
        actions={r.statut === 'OUVERTE' && peut('RESPONSABLE') && <>
          <Button variante="danger" onClick={() => { setDecision('REFUSÉE'); setReponse(''); setErr(null); }}>Refuser</Button>
          <Button variante="primaire" onClick={() => { setDecision('ACCEPTÉE'); setReponse(''); setErr(null); }}>Accepter le retour</Button>
        </>} />
      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Panel titre="Demande du client">
          <Definition items={[['Motif', MOTIFS[r.motif]], ['Reçue le', dateHeure(r.date_creation)], ['Description', <span className="whitespace-pre-line">{r.description}</span>]]} />
        </Panel>
        <Panel titre="Décision">
          {r.statut === 'OUVERTE' ? <p className="text-[13px] text-muted">En attente d’un responsable. Valeur des unités concernées : <strong className="text-ink">{montant(valeur)}</strong>.</p> : (
            <Definition items={[['Décision', <Statut valeur={r.statut} />], ['Par', r.traite_par], ['Le', dateHeure(r.date_traitement)], ['Réponse', r.reponse],
              ['Avoir', r.reference_avoir ? <><Code>{r.reference_avoir}</Code> · <strong>{montant(r.montant_avoir)}</strong></> : null]]} />
          )}
        </Panel>
      </div>
      <Panel titre="Produits concernés" flush>
        <TableWrap><table className="table-tp">
          <thead><tr><th>Produit</th><th>Lots livrés</th><th className="num">Réclamé</th><th className="num">Commandé</th></tr></thead>
          <tbody>{r.lignes.map((l: any) => (
            <tr key={l.id_ligne}>
              <td><div>{l.designation}</div><Code className="text-[11.5px] text-muted">{l.code_produit}</Code></td>
              <td><div className="flex flex-col gap-1">{l.lots.map((x: any) => (
                <Link key={x.id_lot} to={`/lots/${x.id_lot}`} className="inline-flex items-center gap-1.5 text-[12.5px]"><LotTag numero={x.numero_lot} compact /><span className="text-muted">× {x.quantite}</span></Link>
              ))}</div></td>
              <td className="num font-medium">{nombre(l.quantite)}</td><td className="num text-muted">{nombre(l.quantite_commandee)}</td>
            </tr>
          ))}</tbody>
        </table></TableWrap>
      </Panel>
      <Modal titre={decision === 'ACCEPTÉE' ? 'Accepter le retour' : 'Refuser la réclamation'} ouvert={!!decision} onClose={() => setDecision(null)}
        pied={<><Button onClick={() => setDecision(null)}>Retour</Button><Button variante={decision === 'REFUSÉE' ? 'danger' : 'primaire'} chargement={envoi} onClick={traiter}>Confirmer</Button></>}>
        <div className="flex flex-col gap-3">
          {decision === 'ACCEPTÉE' && <p className="text-muted">Un avoir de <strong className="text-ink">{montant(valeur)}</strong> est émis. Les unités reprises sont placées en zone quarantaine et ne reviennent jamais en vente.</p>}
          <Champ label="Réponse au client"><textarea className="field" rows={3} value={reponse} onChange={(e) => setReponse(e.target.value)} autoFocus /></Champ>
          {err && <Erreur message={err} />}
        </div>
      </Modal>
    </>
  );
}
