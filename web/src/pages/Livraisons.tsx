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

/** File de travail du magasinier : ventes à livrer dont le colis n'est pas encore préparé. */
function APreparer({ onChange }: { onChange: () => void }) {
  const { data, recharger } = useApi<any[]>('/livraisons/a-preparer');
  const toast = useToast();
  const nav = useNavigate();
  const [envoi, setEnvoi] = useState<number | null>(null);
  if (!data || data.length === 0) return null;
  const preparer = async (v: any) => {
    setEnvoi(v.id_commande);
    try {
      const r = await api.post(`/ventes/${v.id_commande}/livraison`, {});
      toast(`Livraison ${r.reference} créée : remettez le colis à un livreur`);
      recharger(); onChange();
    } catch (e: any) { toast(e.message, 'erreur'); } finally { setEnvoi(null); }
  };
  return (
    <Panel titre={`Colis à préparer (${data.length})`} className="mb-4">
      <p className="mb-3 text-[13px] text-muted">Ventes confirmées à livrer. Préparez le colis, puis remettez-le à un livreur depuis la liste ci-dessous.</p>
      <TableWrap><table className="table-tp">
        <thead><tr><th>Vente</th><th>Commandée le</th><th>Client</th><th>Adresse</th><th className="num">Unités</th><th>Paiement</th><th /></tr></thead>
        <tbody>{data.map((v) => (
          <tr key={v.id_commande}>
            <td><button className="appui text-officine hover:underline" onClick={() => nav(`/ventes/${v.id_commande}`)}><Code>{v.reference_commande}</Code></button></td>
            <td className="whitespace-nowrap text-muted">{dateHeure(v.date_commande)}</td>
            <td><span className="block max-w-[180px] truncate">{v.client}</span></td>
            <td><span className="block max-w-[240px] truncate text-[13px] text-muted">{v.adresse_livraison ?? '—'}</span></td>
            <td className="num">{nombre(v.nb_unites)}</td>
            <td className="text-[13px]">{v.statut === 'PAYÉE' ? 'Payée' : v.mode_paiement_prevu === 'À_LA_LIVRAISON' ? 'À la livraison' : 'À encaisser'}</td>
            <td className="text-right"><Button variante="primaire" chargement={envoi === v.id_commande} onClick={() => preparer(v)}>Préparer la livraison</Button></td>
          </tr>))}
        </tbody></table></TableWrap>
    </Panel>
  );
}

export function Livraisons() {
  const [statut, setStatut] = useState<FiltreLiv>('');
  const { data, erreur, recharger } = useApi<any[]>(`/livraisons${qs({ statut })}`, [statut]);
  const nav = useNavigate();
  const { peut } = useAuth();
  return (
    <>
      <PageHeader titre="Livraisons" sousTitre="Créées depuis une vente validée ; le client remet son code de confirmation au livreur" />
      {peut('MAGASINIER') && <APreparer onChange={recharger} />}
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

/**
 * « Mes livraisons » : la seule page du livreur. Il voit les colis qui lui sont confiés,
 * confirme la remise avec le code que lui donne le client, ou déclare un échec.
 */
export function MesLivraisons() {
  const [statut, setStatut] = useState<'' | 'LIVRÉE'>('');
  const { data, erreur, recharger } = useApi<any[]>(`/livraisons${qs({ statut })}`, [statut]);
  const [action, setAction] = useState<{ l: any; a: 'LIVRÉE' | 'ÉCHEC' } | null>(null);
  const enCours = data?.filter((l) => l.statut === 'EXPÉDIÉE') ?? [];
  return (
    <>
      <PageHeader titre="Mes livraisons" sousTitre="Demandez au client son code à 6 chiffres : sans lui, la remise ne peut pas être confirmée" />
      <div className="mb-3"><Filtres<'' | 'LIVRÉE'> valeur={statut} onChange={setStatut} options={[['', 'À livrer'], ['LIVRÉE', 'Livrées']]} /></div>
      {erreur && <Erreur message={erreur} />}
      {!data ? <Chargement /> : data.length === 0 ? <Panel><Vide>{statut ? 'Aucune livraison terminée.' : 'Aucun colis ne vous est confié pour le moment.'}</Vide></Panel> : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((l) => (
            <Panel key={l.id_livraison} titre={l.client} actions={<Statut valeur={l.statut} />}>
              <Definition items={[['Livraison', <Code>{l.reference}</Code>], ['Adresse', <span className="whitespace-pre-line">{l.adresse}</span>],
                ['Téléphone', l.telephone ? <a className="text-officine hover:underline" href={`tel:${l.telephone.replace(/\s/g, '')}`}>{l.telephone}</a> : '—'],
                ['Colis', `${nombre(l.nb_unites)} unité(s)`], ['Remis le', dateHeure(l.date_expedition)],
                ...(l.statut !== 'LIVRÉE' && Number(l.reste_a_payer) > 0 && l.mode_paiement_prevu === 'À_LA_LIVRAISON' ? [['À encaisser', <span className="font-semibold text-vigilance">{montant(l.reste_a_payer)}</span>] as [string, any]] : []),
                ...(l.montant_encaisse ? [['Encaissé', `${montant(l.montant_encaisse)} · ${l.mode_encaissement === 'ESPÈCES' ? 'espèces' : 'Mobile Money'}`] as [string, any]] : [])]} />
              {l.statut === 'EXPÉDIÉE' && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variante="primaire" onClick={() => setAction({ l, a: 'LIVRÉE' })}>Confirmer la remise</Button>
                  <Button variante="danger" onClick={() => setAction({ l, a: 'ÉCHEC' })}>Signaler un échec</Button>
                </div>
              )}
            </Panel>
          ))}
        </div>
      )}
      {!statut && data && data.length > 0 && enCours.length === 0 && <p className="mt-3 text-[13px] text-muted">Les colis en échec attendent une nouvelle remise par le magasin.</p>}
      <ActionLivraison action={action?.a ?? null} idCommande={action?.l.id_commande} livraison={action?.l} onClose={() => setAction(null)} onDone={recharger} />
    </>
  );
}

/** Panneau « Livraison » de la fiche vente. */
export function PanneauLivraison({ vente, onChange }: { vente: any; onChange: () => void }) {
  const { peut, user } = useAuth();
  const toast = useToast();
  const [action, setAction] = useState<null | 'EXPÉDIÉE' | 'LIVRÉE' | 'ÉCHEC'>(null);
  const [envoi, setEnvoi] = useState(false);
  const l = vente.livraison;
  const livrable = ['VALIDÉE', 'PARTIELLEMENT_PAYÉE', 'PAYÉE'].includes(vente.statut);
  // Le magasinier prépare et confie le colis ; seul le livreur désigné confirme (l'administrateur peut tout faire).
  const preparer = peut('MAGASINIER');
  const confirmer = !!l && (user!.roles.includes('ADMINISTRATEUR') || (l.id_livreur == null ? peut('MAGASINIER') : Number(l.id_livreur) === user!.id));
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
          {preparer && <Button variante="primaire" chargement={envoi} onClick={creer}>Préparer la livraison</Button>}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <Definition items={[['Référence', <Code>{l.reference}</Code>], ['Adresse', <span className="whitespace-pre-line">{l.adresse}</span>],
              ['Téléphone', l.telephone], ['Livreur', l.livreur], ['Reçu par', l.receptionnaire]]} />
            {l.statut !== 'LIVRÉE' && (preparer || confirmer) && (
              <div className="mt-3 flex flex-wrap gap-2">
                {preparer && ['EN_PRÉPARATION', 'ÉCHEC'].includes(l.statut) && <Button variante="primaire" onClick={() => setAction('EXPÉDIÉE')}>{l.statut === 'ÉCHEC' ? 'Nouvelle tentative' : 'Remettre au livreur'}</Button>}
                {confirmer && l.statut === 'EXPÉDIÉE' && <Button variante="primaire" onClick={() => setAction('LIVRÉE')}>Confirmer la remise</Button>}
                {confirmer && l.statut === 'EXPÉDIÉE' && <Button variante="danger" onClick={() => setAction('ÉCHEC')}>Signaler un échec</Button>}
              </div>
            )}
            {l.statut === 'EXPÉDIÉE' && !confirmer && <p className="mt-3 text-[13px] text-muted">Seul le livreur ({l.livreur}) confirme la remise, avec le code du client.</p>}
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
      {l && <ActionLivraison action={action} idCommande={vente.id_commande} livraison={{ ...l, reste_a_payer: vente.reste_a_payer, mode_paiement_prevu: vente.mode_paiement_prevu }} onClose={() => setAction(null)} onDone={onChange} />}
    </Panel>
  );
}

function ActionLivraison({ action, idCommande, livraison, onClose, onDone }: {
  action: null | 'EXPÉDIÉE' | 'LIVRÉE' | 'ÉCHEC'; idCommande?: number; livraison?: any; onClose: () => void; onDone: () => void;
}) {
  const [f, setF] = useState({ id_livreur: '', code: '', receptionnaire: '', commentaire: '' });
  // Paiement à la livraison : ce que le livreur a encaissé (le comptable le confirmera à la remise de l'argent).
  const reste = Number(livraison?.reste_a_payer ?? 0);
  const aLaLivraison = livraison?.mode_paiement_prevu === 'À_LA_LIVRAISON';
  const [enc, setEnc] = useState({ mode: '', montant: '' });
  const [livreurs, setLivreurs] = useState<any[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (!action) return;
    setF({ id_livreur: livraison?.id_livreur ? String(livraison.id_livreur) : '', code: '', receptionnaire: '', commentaire: '' });
    setEnc({ mode: aLaLivraison ? 'ESPÈCES' : '', montant: reste > 0 ? String(reste) : '' });
    setErreur(null);
    if (action === 'EXPÉDIÉE') api.get<any[]>('/livreurs').then(setLivreurs).catch((e) => setErreur(e.message));
  }, [action, livraison?.id_livreur]);
  const titres = { EXPÉDIÉE: 'Remettre au livreur', LIVRÉE: 'Confirmer la remise au client', ÉCHEC: 'Signaler un échec de livraison' };
  const envoyer = async () => {
    setEnvoi(true); setErreur(null);
    try {
      const encaissement = action === 'LIVRÉE' && reste > 0 && enc.mode ? { mode_encaissement: enc.mode, montant_encaisse: Number(enc.montant) } : {};
      await api.post(`/ventes/${idCommande}/livraison/statut`, { statut: action, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), ...encaissement });
      toast('Livraison mise à jour'); onDone(); onClose();
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal titre={action ? titres[action] : ''} ouvert={!!action} onClose={onClose}
      pied={<><Button onClick={onClose}>Retour</Button><Button variante={action === 'ÉCHEC' ? 'danger' : 'primaire'} chargement={envoi} onClick={envoyer}>Enregistrer</Button></>}>
      <div className="flex flex-col gap-4">
        {action === 'EXPÉDIÉE' && (
          <Champ label="Livreur" aide="Lui seul pourra confirmer la remise, avec le code du client.">
            {livreurs && livreurs.length === 0
              ? <p className="text-[13px] text-alerte">Aucun compte livreur actif : demandez à l’administrateur d’en créer un.</p>
              : <select className="field" value={f.id_livreur} onChange={set('id_livreur')} autoFocus>
                  <option value="">Choisir…</option>
                  {livreurs?.map((u) => <option key={u.id_utilisateur} value={u.id_utilisateur}>{[u.prenom, u.nom].filter(Boolean).join(' ')}{u.telephone ? ` · ${u.telephone}` : ''}</option>)}
                </select>}
          </Champ>
        )}
        {action === 'LIVRÉE' && <>
          <Champ label="Code de confirmation" aide="Le client le lit dans son compte sur la boutique : c’est la preuve de livraison.">
            <input className="field font-mono text-[18px] tracking-[0.3em]" inputMode="numeric" maxLength={6} value={f.code} onChange={set('code')} autoFocus />
          </Champ>
          <Champ label="Reçu par"><input className="field" value={f.receptionnaire} onChange={set('receptionnaire')} /></Champ>
          {reste > 0 && (
            <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
              <div className="text-[13px]">{aLaLivraison ? <>Paiement à la livraison : <span className="font-semibold">{montant(reste)}</span> à encaisser.</> : <>Reste à payer : {montant(reste)}.</>}</div>
              <Champ label="Le client a payé">
                <select className="field" value={enc.mode} onChange={(e) => setEnc({ ...enc, mode: e.target.value })}>
                  <option value="ESPÈCES">En espèces</option>
                  <option value="MOBILE_MONEY">Par Mobile Money</option>
                  {!aLaLivraison && <option value="">Rien (paiement réglé autrement)</option>}
                </select>
              </Champ>
              {enc.mode && <Champ label="Montant encaissé" aide="Vous le remettrez au comptable, qui le confirmera.">
                <input className="field tabular-nums" inputMode="decimal" value={enc.montant} onChange={(e) => setEnc({ ...enc, montant: e.target.value })} />
              </Champ>}
            </div>
          )}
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
