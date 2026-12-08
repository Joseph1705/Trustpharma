import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { useApi, useDebounce } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { date, montant } from '../lib/format';
import { Button, Champ, Chargement, Code, Definition, Erreur, Filtres, Modal, PageHeader, Panel, Pastille, Recherche, Statut, TableWrap, Vide, useToast, cx } from '../components/ui';

type Type = '' | 'B2B' | 'B2C';

export function Clients() {
  const [q, setQ] = useState('');
  const [type, setType] = useState<Type>('');
  const dq = useDebounce(q);
  const { data, erreur, recharger } = useApi<any[]>(`/clients${qs({ q: dq, type })}`, [dq, type]);
  const [creation, setCreation] = useState(false);
  const { peut } = useAuth();
  const nav = useNavigate();
  return (
    <>
      <PageHeader titre="Clients" sousTitre="Officines partenaires (B2B) et clients directs (B2C)"
        actions={peut('VENDEUR') && <Button variante="primaire" onClick={() => setCreation(true)}>Nouveau client</Button>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Recherche valeur={q} onChange={setQ} placeholder="Code, nom, raison sociale, téléphone" />
        <Filtres<Type> valeur={type} onChange={setType} options={[['', 'Tous'], ['B2B', 'Officines'], ['B2C', 'Particuliers']]} />
      </div>
      {erreur && <Erreur message={erreur} />}
      <Panel flush>
        {!data ? <Chargement /> : data.length === 0 ? <Vide>Aucun client ne correspond.</Vide> : (
          <TableWrap><table className="table-tp">
            <thead><tr><th>Code</th><th>Client</th><th>Type</th><th>Agrément</th><th>Téléphone</th><th className="num">Ventes</th><th className="num">Total acheté</th></tr></thead>
            <tbody>{data.map((c) => (
              <tr key={c.id_client} className={cx('cliquable', !c.compte_actif && 'opacity-55')} onClick={() => nav(`/clients/${c.id_client}`)}>
                <td><Code>{c.code_client}</Code></td><td>{c.libelle} {!c.compte_actif && <Pastille>Désactivé</Pastille>}</td>
                <td><Pastille ton={c.type_client === 'B2B' ? 'officine' : 'neutre'}>{c.type_client === 'B2B' ? 'Officine' : 'Particulier'}</Pastille></td>
                <td><span className="inline-flex items-center gap-2"><Code className="text-muted">{c.numero_agrement ?? '—'}</Code>{c.numero_agrement && !c.agrement_verifie && <Pastille ton="vigilance">À vérifier</Pastille>}</span></td><td className="text-muted">{c.telephone ?? '—'}</td>
                <td className="num">{c.nb_ventes}</td><td className="num">{montant(c.total_achats)}</td>
              </tr>))}
            </tbody></table></TableWrap>
        )}
      </Panel>
      <ClientForm ouvert={creation} onClose={() => setCreation(false)} onSaved={(c) => { recharger(); nav(`/clients/${c.id_client}`); }} />
    </>
  );
}

export function ClientForm({ ouvert, onClose, onSaved, client }: { ouvert: boolean; onClose: () => void; onSaved: (c: any) => void; client?: any }) {
  const vide = { type_client: 'B2B', nom: '', prenom: '', raison_sociale: '', email: '', telephone: '', adresse: '', numero_agrement: '', compte_actif: true, agrement_verifie: true };
  const [f, setF] = useState<any>(vide);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const toast = useToast();
  useEffect(() => { if (ouvert) { setErreur(null); setF(client ? { ...vide, ...Object.fromEntries(Object.entries(client).map(([k, v]) => [k, v ?? ''])) } : vide); } }, [ouvert]); // eslint-disable-line
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const enregistrer = async () => {
    setEnvoi(true); setErreur(null);
    const body: any = { nom: f.nom || null, prenom: f.prenom || null, raison_sociale: f.raison_sociale || null, email: f.email || null, telephone: f.telephone || null, adresse: f.adresse || null, numero_agrement: f.numero_agrement || null };
    try {
      const r = client ? await api.put(`/clients/${client.id_client}`, { ...body, compte_actif: f.compte_actif, ...(body.numero_agrement ? { agrement_verifie: !!f.agrement_verifie } : {}) }) : await api.post('/clients', { ...body, type_client: f.type_client });
      toast(client ? 'Client enregistré' : `Client créé : ${r.code_client}`); onSaved(r); onClose();
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };
  const b2b = f.type_client === 'B2B';
  return (
    <Modal titre={client ? `Modifier ${client.code_client}` : 'Nouveau client'} ouvert={ouvert} onClose={onClose}
      pied={<><Button onClick={onClose}>Annuler</Button><Button variante="primaire" chargement={envoi} onClick={enregistrer}>{client ? 'Enregistrer' : 'Créer le client'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {!client && <div className="sm:col-span-2"><Filtres valeur={f.type_client} onChange={(v) => setF({ ...f, type_client: v })} options={[['B2B', 'Officine / professionnel'], ['B2C', 'Particulier']]} /></div>}
        {b2b ? <>
          <Champ label="Raison sociale" className="sm:col-span-2"><input className="field" value={f.raison_sociale} onChange={set('raison_sociale')} /></Champ>
          <Champ label="N° d’agrément" aide="Ouvre les stupéfiants, psychotropes et la vente sans ordonnance individuelle"><input className="field font-mono" value={f.numero_agrement} onChange={(e) => setF({ ...f, numero_agrement: e.target.value, agrement_verifie: true })} /></Champ>
          <Champ label="Nom du contact"><input className="field" value={f.nom} onChange={set('nom')} /></Champ>
          {client && f.numero_agrement && (
            <label className={cx('sm:col-span-2 flex items-start gap-2.5 rounded-md px-3 py-2.5', f.agrement_verifie ? 'bg-conforme-soft text-conforme' : 'bg-vigilance-soft text-vigilance')}>
              <input type="checkbox" className="mt-0.5 size-4 accent-[#1d6f48]" checked={!!f.agrement_verifie} onChange={(e) => setF({ ...f, agrement_verifie: e.target.checked })} />
              <span><b className="font-semibold">Agrément vérifié</b> — j’ai contrôlé le justificatif. {!client.agrement_verifie && client.numero_agrement && 'Numéro déclaré par le client sur la boutique : tant que cette case n’est pas cochée, il ne peut commander ni stupéfiants ni psychotropes.'}</span>
            </label>
          )}
        </> : <>
          <Champ label="Nom"><input className="field" value={f.nom} onChange={set('nom')} /></Champ>
          <Champ label="Prénom"><input className="field" value={f.prenom} onChange={set('prenom')} /></Champ>
        </>}
        <Champ label="Téléphone"><input className="field" value={f.telephone} onChange={set('telephone')} /></Champ>
        <Champ label="E-mail"><input className="field" type="email" value={f.email} onChange={set('email')} /></Champ>
        <Champ label="Adresse" className="sm:col-span-2"><textarea className="field" rows={2} value={f.adresse} onChange={set('adresse')} /></Champ>
        {client && <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-officine" checked={f.compte_actif} onChange={(e) => setF({ ...f, compte_actif: e.target.checked })} /> Compte actif</label>}
      </div>
      {erreur && <div className="mt-4"><Erreur message={erreur} /></div>}
    </Modal>
  );
}

export function ClientDetail() {
  const { id } = useParams();
  const { data: c, erreur, recharger } = useApi(`/clients/${id}`, [id]);
  const [edition, setEdition] = useState(false);
  const { peut } = useAuth();
  const nav = useNavigate();
  if (erreur) return <Erreur message={erreur} />;
  if (!c) return <Chargement />;
  return (
    <>
      <PageHeader retour={<Link to="/clients" className="text-officine hover:underline">Clients</Link>} titre={c.libelle}
        sousTitre={<span className="flex items-center gap-2"><Code>{c.code_client}</Code><Pastille ton={c.type_client === 'B2B' ? 'officine' : 'neutre'}>{c.type_client === 'B2B' ? 'Officine' : 'Particulier'}</Pastille>{!c.compte_actif && <Pastille>Désactivé</Pastille>}</span>}
        actions={peut('VENDEUR') && <>
          <Button onClick={() => setEdition(true)}>Modifier</Button>
          {c.compte_actif && <Button variante="primaire" onClick={() => nav(`/ventes/nouvelle?client=${c.id_client}`)}>Nouvelle vente</Button>}
        </>} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Panel titre="Coordonnées">
          <Definition items={[['Agrément', c.numero_agrement && <span className="inline-flex flex-wrap items-center gap-2"><Code>{c.numero_agrement}</Code>{c.agrement_verifie ? <Pastille ton="conforme">Vérifié</Pastille> : <Pastille ton="vigilance">À vérifier</Pastille>}</span>], ['Contact', [c.prenom, c.nom].filter(Boolean).join(' ')], ['Téléphone', c.telephone], ['E-mail', c.email], ['Adresse', c.adresse], ['Client depuis', date(c.date_inscription)]]} />
        </Panel>
        <Panel titre="Historique des ventes" flush>
          {c.ventes.length === 0 ? <Vide>Aucune vente pour ce client.</Vide> : (
            <TableWrap><table className="table-tp">
              <thead><tr><th>Référence</th><th>Date</th><th>Statut</th><th className="num">Montant</th></tr></thead>
              <tbody>{c.ventes.map((v: any) => (
                <tr key={v.id_commande} className="cliquable" onClick={() => nav(`/ventes/${v.id_commande}`)}>
                  <td><Code>{v.reference_commande}</Code></td><td className="text-muted">{date(v.date_commande)}</td><td><Statut valeur={v.statut} /></td><td className="num">{montant(v.montant_total)}</td>
                </tr>))}
              </tbody></table></TableWrap>
          )}
        </Panel>
      </div>
      <ClientForm ouvert={edition} onClose={() => setEdition(false)} onSaved={() => recharger()} client={c} />
    </>
  );
}
