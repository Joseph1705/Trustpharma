import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useApi } from '../lib/hooks';
import { useAuth, LIBELLES_ROLES, type Role } from '../lib/auth';
import { date, dateHeure } from '../lib/format';
import { Button, Champ, Chargement, Code, Erreur, Modal, PageHeader, Panel, Pastille, TableWrap, Vide, useToast, cx } from '../components/ui';

const ROLES = Object.keys(LIBELLES_ROLES) as Role[];

export function Utilisateurs() {
  const { data, erreur, recharger } = useApi<any[]>('/utilisateurs');
  const [edition, setEdition] = useState<any | null>(null);
  if (erreur) return <Erreur message={erreur} />;
  return (
    <>
      <PageHeader titre="Utilisateurs" sousTitre="Chaque personne a son propre compte : toutes les opérations sont signées de son identifiant."
        actions={<Button variante="primaire" onClick={() => setEdition({})}>Nouvel utilisateur</Button>} />
      <Panel flush>
        {!data ? <Chargement /> : (
          <TableWrap><table className="table-tp">
            <thead><tr><th>Identifiant</th><th>Nom</th><th>Rôles</th><th>E-mail</th><th>Créé le</th><th>État</th></tr></thead>
            <tbody>{data.map((u) => (
              <tr key={u.id_utilisateur} className={cx('cliquable', !u.actif && 'opacity-55')} onClick={() => setEdition(u)}>
                <td><Code>{u.login}</Code></td><td>{[u.prenom, u.nom].filter(Boolean).join(' ')}</td>
                <td><div className="flex flex-wrap gap-1">{u.roles.map((r: Role) => <Pastille key={r} ton="officine">{LIBELLES_ROLES[r]}</Pastille>)}</div></td>
                <td className="text-muted">{u.email ?? '—'}</td><td className="text-muted">{date(u.date_creation)}</td>
                <td>{u.actif ? <Pastille ton="conforme">Actif</Pastille> : <Pastille>Désactivé</Pastille>}</td>
              </tr>))}
            </tbody></table></TableWrap>
        )}
      </Panel>
      <UtilisateurForm u={edition} onClose={() => setEdition(null)} onSaved={recharger} />
    </>
  );
}

function UtilisateurForm({ u, onClose, onSaved }: { u: any | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const toast = useToast();
  const nouveau = u && !u.id_utilisateur;
  useEffect(() => { if (u) { setErreur(null); setF({ login: u.login ?? '', nom: u.nom ?? '', prenom: u.prenom ?? '', email: u.email ?? '', telephone: u.telephone ?? '', actif: u.actif ?? true, roles: u.roles ?? [], mot_de_passe: '' }); } }, [u]);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const enregistrer = async () => {
    setEnvoi(true); setErreur(null);
    const body = { ...f, prenom: f.prenom || null, email: f.email || null, telephone: f.telephone || null, mot_de_passe: f.mot_de_passe || undefined };
    try {
      if (nouveau) await api.post('/utilisateurs', body); else await api.put(`/utilisateurs/${u.id_utilisateur}`, body);
      toast(nouveau ? 'Utilisateur créé' : 'Utilisateur enregistré'); onSaved(); onClose();
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };
  return (
    <Modal titre={nouveau ? 'Nouvel utilisateur' : `Modifier ${u?.login ?? ''}`} ouvert={!!u} onClose={onClose}
      pied={<><Button onClick={onClose}>Annuler</Button><Button variante="primaire" chargement={envoi} onClick={enregistrer}>{nouveau ? 'Créer l’utilisateur' : 'Enregistrer'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ label="Identifiant"><input className="field font-mono" value={f.login ?? ''} onChange={set('login')} autoComplete="off" /></Champ>
        <Champ label={nouveau ? 'Mot de passe' : 'Nouveau mot de passe'} aide={nouveau ? '10 caractères minimum' : 'Laisser vide pour ne pas changer'}>
          <input className="field" type="password" value={f.mot_de_passe ?? ''} onChange={set('mot_de_passe')} autoComplete="new-password" />
        </Champ>
        <Champ label="Nom"><input className="field" value={f.nom ?? ''} onChange={set('nom')} /></Champ>
        <Champ label="Prénom"><input className="field" value={f.prenom ?? ''} onChange={set('prenom')} /></Champ>
        <Champ label="E-mail"><input className="field" type="email" value={f.email ?? ''} onChange={set('email')} /></Champ>
        <Champ label="Téléphone"><input className="field" value={f.telephone ?? ''} onChange={set('telephone')} /></Champ>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-[13px] font-medium">Rôles</legend>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {ROLES.map((r) => (
              <label key={r} className="flex items-center gap-2">
                <input type="checkbox" className="size-4 accent-officine" checked={f.roles?.includes(r) ?? false}
                  onChange={(e) => setF({ ...f, roles: e.target.checked ? [...f.roles, r] : f.roles.filter((x: Role) => x !== r) })} />
                {LIBELLES_ROLES[r]}
              </label>
            ))}
          </div>
        </fieldset>
        {!nouveau && <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-officine" checked={f.actif ?? true} onChange={(e) => setF({ ...f, actif: e.target.checked })} /> Compte actif</label>}
      </div>
      {erreur && <div className="mt-4"><Erreur message={erreur} /></div>}
    </Modal>
  );
}

export function Parametres() {
  const { peut, parametres, rechargerParametres } = useAuth();
  const admin = peut();
  const toast = useToast();
  const [p, setP] = useState(parametres);
  const [envoi, setEnvoi] = useState(false);
  const { data: categories, recharger: rc } = useApi<any[]>('/categories');
  const { data: formes, recharger: rf } = useApi<any[]>('/formes');
  const { data: labos, recharger: rl } = useApi<any[]>('/laboratoires');
  const { data: emplacements, recharger: re } = useApi<any[]>('/emplacements');
  const { data: entrepots, recharger: rent } = useApi<any[]>('/entrepots');
  const entrepotsActifs = entrepots?.filter((e) => e.actif) ?? [];
  const { data: journal } = useApi<any[]>(peut('RESPONSABLE') ? '/journal' : null);
  const [ajout, setAjout] = useState<null | 'categorie' | 'forme' | 'labo' | 'emplacement' | 'entrepot'>(null);
  const [champs, setChamps] = useState<any>({});
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => setP(parametres), [parametres]);

  const enregistrer = async () => {
    setEnvoi(true);
    try { await api.put('/parametres', { devise: p.devise, taux_tva: Number(p.taux_tva), jours_alerte_peremption: Number(p.jours_alerte_peremption) }); await rechargerParametres(); toast('Paramètres enregistrés'); }
    catch (e: any) { toast(e.message, 'erreur'); } finally { setEnvoi(false); }
  };
  const creer = async () => {
    setErreur(null);
    try {
      if (ajout === 'categorie') { await api.post('/categories', champs); rc(); }
      if (ajout === 'forme') { await api.post('/formes', champs); rf(); }
      if (ajout === 'labo') { await api.post('/laboratoires', champs); rl(); }
      if (ajout === 'emplacement') { await api.post('/emplacements', { ...champs, id_entrepot: Number(champs.id_entrepot ?? entrepotsActifs[0]?.id_entrepot), temperature_controlee: !!champs.temperature_controlee }); re(); }
      if (ajout === 'entrepot') {
        const body = { nom: champs.nom ?? '', adresse: champs.adresse || null };
        if (champs.id_entrepot) await api.put(`/entrepots/${champs.id_entrepot}`, { ...body, actif: champs.actif });
        else await api.post('/entrepots', { ...body, code_entrepot: champs.code_entrepot ?? '' });
        rent(); re();
      }
      toast(ajout === 'entrepot' && champs.id_entrepot ? 'Entrepôt enregistré' : 'Ajouté au référentiel'); setAjout(null);
    } catch (e: any) { setErreur(e.message); }
  };
  const ouvrir = (a: typeof ajout, initial: any = {}) => { setChamps(initial); setErreur(null); setAjout(a); };
  const c = (k: string) => (e: any) => setChamps({ ...champs, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <>
      <PageHeader titre="Référentiels et paramètres" sousTitre="Codes de catégorie et de forme utilisés dans les codes produits, entrepôts, emplacements et réglages généraux." />
      <div className="mb-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <Panel titre="Paramètres généraux" actions={admin && <Button petit variante="primaire" chargement={envoi} onClick={enregistrer}>Enregistrer</Button>}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Champ label="Devise" aide="Code ISO, ex. CDF ou USD"><input className="field font-mono uppercase" maxLength={3} disabled={!admin} value={p.devise ?? ''} onChange={(e) => setP({ ...p, devise: e.target.value.toUpperCase() })} /></Champ>
            <Champ label="TVA (%)" aide="Appliquée aux nouvelles factures"><input className="field" type="number" min={0} max={100} step="0.01" disabled={!admin} value={p.taux_tva ?? ''} onChange={(e) => setP({ ...p, taux_tva: e.target.value })} /></Champ>
            <Champ label="Alerte péremption (jours)"><input className="field" type="number" min={1} disabled={!admin} value={p.jours_alerte_peremption ?? ''} onChange={(e) => setP({ ...p, jours_alerte_peremption: e.target.value })} /></Champ>
          </div>
          <p className="mt-3 text-[12.5px] text-muted">Devise et taux de TVA restent à confirmer avec votre conseil fiscal (section 11 du document de conception). Les factures portent la mention « Document non fiscal ».</p>
        </Panel>
        <Panel titre="Entrepôts" flush actions={admin && <Button petit onClick={() => ouvrir('entrepot')}>Ajouter</Button>}>
          {!entrepots ? <Chargement /> : entrepots.length === 0 ? <Vide>Aucun entrepôt : créez-en un avant d’ajouter des emplacements.</Vide> : (
            <TableWrap><table className="table-tp">
              <thead><tr><th>Code</th><th>Nom</th><th>Adresse</th><th className="num">Emplacements</th><th>État</th></tr></thead>
              <tbody>{entrepots.map((e) => (
                <tr key={e.id_entrepot} className={cx(admin && 'cliquable', !e.actif && 'opacity-55')}
                  onClick={admin ? () => ouvrir('entrepot', { id_entrepot: e.id_entrepot, code_entrepot: e.code_entrepot, nom: e.nom, adresse: e.adresse ?? '', actif: e.actif }) : undefined}>
                  <td><Code>{e.code_entrepot}</Code></td><td>{e.nom}</td><td className="text-muted">{e.adresse ?? '—'}</td>
                  <td className="num">{e.nb_emplacements}</td>
                  <td>{e.actif ? <Pastille ton="conforme">Actif</Pastille> : <Pastille>Désactivé</Pastille>}</td>
                </tr>))}
              </tbody></table></TableWrap>
          )}
        </Panel>
      </div>
      <div className="mb-5">
        <Panel titre="Emplacements" flush actions={peut('MAGASINIER') && entrepotsActifs.length > 0 && <Button petit onClick={() => ouvrir('emplacement')}>Ajouter</Button>}>
          {!emplacements ? <Chargement /> : (
            <TableWrap><table className="table-tp">
              <thead><tr><th>Code</th><th>Zone</th><th>Entrepôt</th><th className="num">Lots</th></tr></thead>
              <tbody>{emplacements.map((e) => (
                <tr key={e.id_emplacement}><td><Code>{e.code_emplacement}</Code></td><td>{e.zone ?? '—'} {e.temperature_controlee && <Pastille ton="info">2–8 °C</Pastille>}</td><td className="text-muted">{e.code_entrepot}</td><td className="num">{e.nb_lots}</td></tr>
              ))}</tbody></table></TableWrap>
          )}
        </Panel>
      </div>
      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Panel titre="Catégories" flush actions={admin && <Button petit onClick={() => ouvrir('categorie')}>Ajouter</Button>}>
          <ul className="divide-y divide-line">{categories?.map((x) => (
            <li key={x.id_categorie} className="flex items-center justify-between px-4 py-2"><span><Code className="mr-2 font-semibold">{x.code_categorie}</Code>{x.libelle}</span><span className="text-[12.5px] text-muted">{x.nb_produits}</span></li>
          ))}</ul>
        </Panel>
        <Panel titre="Formes galéniques" flush actions={admin && <Button petit onClick={() => ouvrir('forme')}>Ajouter</Button>}>
          <ul className="divide-y divide-line">{formes?.map((x) => <li key={x.id_forme} className="px-4 py-2"><Code className="mr-2 font-semibold">{x.code_forme}</Code>{x.libelle}</li>)}</ul>
        </Panel>
        <Panel titre="Laboratoires" flush actions={peut('RESPONSABLE_ACHATS') && <Button petit onClick={() => ouvrir('labo')}>Ajouter</Button>}>
          {labos?.length === 0 ? <Vide>Aucun laboratoire.</Vide> : <ul className="divide-y divide-line">{labos?.map((x) => <li key={x.id_laboratoire} className="flex justify-between px-4 py-2"><span>{x.nom}</span><span className="text-muted">{x.pays}</span></li>)}</ul>}
        </Panel>
      </div>
      {journal && (
        <Panel titre="Journal d’audit : 15 dernières actions" flush>
          {journal.length === 0 ? <Vide>Aucune action tracée.</Vide> : (
            <TableWrap><table className="table-tp">
              <thead><tr><th>Date</th><th>Action</th><th>Objet</th><th>Détails</th><th>Par</th></tr></thead>
              <tbody>{journal.slice(0, 15).map((j) => (
                <tr key={j.id_journal}>
                  <td className="whitespace-nowrap text-muted">{dateHeure(j.date_action)}</td><td className="text-[13px]">{j.action.replace(/_/g, ' ').toLowerCase()}</td>
                  <td className="text-[13px] text-muted">{j.entite} #{j.id_entite ?? '—'}</td>
                  <td className="max-w-[360px] truncate text-[12.5px] text-muted">{j.details ? (j.details.motif ?? JSON.stringify(j.details)) : '—'}</td><td>{j.login ?? 'système'}</td>
                </tr>))}
              </tbody></table></TableWrap>
          )}
        </Panel>
      )}
      <Modal titre={ajout === 'entrepot' && champs.id_entrepot ? `Modifier l’entrepôt ${champs.code_entrepot}` : { categorie: 'Nouvelle catégorie', forme: 'Nouvelle forme', labo: 'Nouveau laboratoire', emplacement: 'Nouvel emplacement', entrepot: 'Nouvel entrepôt' }[ajout ?? 'categorie']} ouvert={!!ajout} onClose={() => setAjout(null)}
        pied={<><Button onClick={() => setAjout(null)}>Annuler</Button><Button variante="primaire" onClick={creer}>{ajout === 'entrepot' && champs.id_entrepot ? 'Enregistrer' : 'Ajouter'}</Button></>}>
        <div className="flex flex-col gap-4">
          {ajout === 'categorie' && <><Champ label="Code (3 lettres)" aide="Utilisé dans les nouveaux codes produits, jamais modifié ensuite"><input className="field font-mono uppercase" maxLength={3} onChange={c('code_categorie')} /></Champ><Champ label="Libellé"><input className="field" onChange={c('libelle')} /></Champ></>}
          {ajout === 'forme' && <><Champ label="Code (2 lettres)"><input className="field font-mono uppercase" maxLength={2} onChange={c('code_forme')} /></Champ><Champ label="Libellé"><input className="field" onChange={c('libelle')} /></Champ></>}
          {ajout === 'labo' && <><Champ label="Nom"><input className="field" onChange={c('nom')} /></Champ><Champ label="Pays"><input className="field" onChange={c('pays')} /></Champ></>}
          {ajout === 'emplacement' && <>
            <Champ label="Entrepôt"><select className="field" onChange={c('id_entrepot')}>{entrepotsActifs.map((e) => <option key={e.id_entrepot} value={e.id_entrepot}>{e.code_entrepot} · {e.nom}</option>)}</select></Champ>
            <Champ label="Code" aide="Ex. A-03-02 (allée, travée, niveau)"><input className="field font-mono uppercase" onChange={c('code_emplacement')} /></Champ>
            <Champ label="Zone"><input className="field" onChange={c('zone')} /></Champ>
            <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-officine" onChange={c('temperature_controlee')} /> Température contrôlée (2–8 °C)</label>
          </>}
          {ajout === 'entrepot' && <>
            <Champ label="Code" aide={champs.id_entrepot ? 'Le code n’est plus modifiable après création' : 'Ex. KIN-02 (majuscules, chiffres et tirets)'}>
              <input className="field font-mono uppercase" disabled={!!champs.id_entrepot} value={champs.code_entrepot ?? ''} onChange={c('code_entrepot')} />
            </Champ>
            <Champ label="Nom"><input className="field" value={champs.nom ?? ''} onChange={c('nom')} /></Champ>
            <Champ label="Adresse"><textarea className="field" rows={2} value={champs.adresse ?? ''} onChange={c('adresse')} /></Champ>
            {champs.id_entrepot && <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-officine" checked={champs.actif ?? true} onChange={c('actif')} /> Entrepôt actif</label>}
          </>}
          {erreur && <Erreur message={erreur} />}
        </div>
      </Modal>
    </>
  );
}
