import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApi } from '../lib/hooks';
import { useCompte } from '../lib/compte';
import { MODES, STATUTS_CLIENT, cx, date, dateHeure, prix } from '../lib/format';
import { Champ, Chargement, Erreur } from '../components/ui';
import { SuiviLivraison, Reclamations } from '../components/ApresVente';

function StatutCommande({ statut }: { statut: string }) {
  const [libelle, ton] = STATUTS_CLIENT[statut] ?? [statut, 'bg-paper text-muted'];
  return <span className={cx('inline-flex h-7 items-center rounded-full px-3 text-[13px] font-medium whitespace-nowrap', ton)}>{libelle}</span>;
}

export function Compte() {
  const { compte, pret, deconnecter, setCompte } = useCompte();
  const { data: commandes, erreur } = useApi<any[]>(compte ? '/commandes' : null);
  const [edition, setEdition] = useState(false);
  const nav = useNavigate();
  if (!pret) return null;
  if (!compte) return <Navigate to="/connexion" replace />;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight">{compte.libelle}</h1>
          <div className="text-muted">Compte {compte.type_client === 'B2B' ? 'professionnel' : 'particulier'} · <span className="font-mono text-[14px]">{compte.code_client}</span>{compte.professionnel_agree && ' · officine agréée'}</div>
          {compte.type_client === 'B2B' && compte.numero_agrement && !compte.agrement_verifie && (
            <p className="mt-2 rounded-xl bg-vigilance-soft px-4 py-2.5 text-[14.5px] text-vigilance">Votre numéro d’agrément est en cours de vérification par notre équipe. D’ici là, les produits réservés aux professionnels ne sont pas commandables.</p>
          )}
        </div>
        <div className="flex gap-2">
          <button className="btn btn-secondaire" onClick={() => setEdition(!edition)}>{edition ? 'Fermer' : 'Mes informations'}</button>
          <button className="btn btn-secondaire" onClick={async () => { await deconnecter(); nav('/'); }}>Se déconnecter</button>
        </div>
      </div>
      {edition && <MesInformations onSaved={(c) => { setCompte(c); setEdition(false); }} />}
      <h2 className="mb-3 text-[20px] font-semibold">Mes commandes</h2>
      {erreur && <Erreur message={erreur} />}
      {!commandes ? <Chargement /> : commandes.length === 0 ? (
        <div className="rounded-2xl bg-paper px-6 py-10 text-center text-muted">Aucune commande pour l’instant. <Link to="/" className="font-medium text-officine underline">Voir le catalogue</Link></div>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {commandes.map((c) => (
            <li key={c.id_commande}>
              <Link to={`/compte/commandes/${c.id_commande}`} className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 transition-colors hover:bg-paper active:bg-officine-soft">
                <span className="font-mono text-[14.5px] font-semibold">{c.reference_commande}</span>
                <span className="text-[14.5px] text-muted">{dateHeure(c.date_commande)} · {c.nb_lignes} produit{c.nb_lignes > 1 ? 's' : ''}{c.canal !== 'EN_LIGNE' ? ' · en agence' : ''}</span>
                <span className="ml-auto flex items-center gap-2">
                  {c.statut_livraison && <span className="text-[13px] text-muted">{({ EN_PRÉPARATION: 'En préparation', EXPÉDIÉE: 'En route', LIVRÉE: 'Livrée', ÉCHEC: 'Livraison à reprogrammer' } as Record<string, string>)[c.statut_livraison]}</span>}
                  <StatutCommande statut={c.statut} />
                </span>
                <span className="w-32 text-right font-semibold tabular-nums">{prix(c.montant_ttc ?? c.montant_total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function MesInformations({ onSaved }: { onSaved: (c: any) => void }) {
  const { compte } = useCompte();
  const [f, setF] = useState({ nom: compte?.nom ?? '', prenom: compte?.prenom ?? '', raison_sociale: compte?.raison_sociale ?? '', telephone: compte?.telephone ?? '', adresse: compte?.adresse ?? '' });
  const [mdp, setMdp] = useState({ actuel: '', nouveau: '' });
  const [msg, setMsg] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const enregistrer = async (e: React.FormEvent) => {
    e.preventDefault(); setErreur(null); setMsg(null);
    try {
      const c = await api.put('/compte', { ...f, prenom: f.prenom || null, raison_sociale: f.raison_sociale || null, adresse: f.adresse || null, telephone: f.telephone || null, nom: f.nom || null });
      if (mdp.nouveau) { await api.put('/compte/mot-de-passe', mdp); setMdp({ actuel: '', nouveau: '' }); }
      onSaved(c);
    } catch (e: any) { setErreur(e.message); }
  };
  return (
    <form onSubmit={enregistrer} className="apparait mb-8 grid gap-4 rounded-2xl border border-line p-5 sm:grid-cols-2">
      {compte?.type_client === 'B2B' && <Champ label="Raison sociale" className="sm:col-span-2"><input className="field" required value={f.raison_sociale} onChange={set('raison_sociale')} /></Champ>}
      <Champ label="Nom"><input className="field" required={compte?.type_client === 'B2C'} value={f.nom} onChange={set('nom')} /></Champ>
      <Champ label="Prénom"><input className="field" value={f.prenom} onChange={set('prenom')} /></Champ>
      <Champ label="Téléphone"><input className="field" type="tel" value={f.telephone} onChange={set('telephone')} /></Champ>
      <Champ label="E-mail" aide="Pour le changer, contactez-nous"><input className="field bg-paper" value={compte?.email ?? ''} disabled /></Champ>
      <Champ label="Adresse" className="sm:col-span-2"><textarea className="field" value={f.adresse} onChange={set('adresse')} /></Champ>
      <Champ label="Mot de passe actuel" aide="Seulement pour changer de mot de passe"><input className="field" type="password" autoComplete="current-password" value={mdp.actuel} onChange={(e) => setMdp({ ...mdp, actuel: e.target.value })} /></Champ>
      <Champ label="Nouveau mot de passe"><input className="field" type="password" minLength={8} autoComplete="new-password" value={mdp.nouveau} onChange={(e) => setMdp({ ...mdp, nouveau: e.target.value })} /></Champ>
      {erreur && <div className="sm:col-span-2"><Erreur message={erreur} /></div>}
      {msg && <div className="sm:col-span-2 text-conforme">{msg}</div>}
      <div className="sm:col-span-2"><button className="btn btn-primaire">Enregistrer</button></div>
    </form>
  );
}

const ETAPES = [['Reçue', 'BROUILLON'], ['Confirmée et facturée', 'VALIDÉE'], ['Payée', 'PAYÉE']] as const;

export function Commande() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { compte, pret } = useCompte();
  const { data: c, erreur, setData } = useApi<any>(compte ? `/commandes/${id}` : null);
  const [ref, setRef] = useState('');
  const [mode, setMode] = useState<'MOBILE_MONEY' | 'VIREMENT'>('MOBILE_MONEY');
  const [action, setAction] = useState<string | null>(null);
  const [payerADistance, setPayerADistance] = useState(false);
  const [erreurAction, setErreurAction] = useState<string | null>(null);
  if (!pret) return null;
  if (!compte) return <Navigate to="/connexion" replace />;
  if (erreur) return <Erreur message={erreur} />;
  if (!c) return <Chargement />;

  const rang = c.statut === 'ANNULÉE' ? -1 : c.statut === 'BROUILLON' ? 0 : c.statut === 'PAYÉE' ? 2 : 1;
  const agir = async (nom: string, fn: () => Promise<any>) => {
    setAction(nom); setErreurAction(null);
    try { setData(await fn()); setRef(''); } catch (e: any) { setErreurAction(e.message); } finally { setAction(null); }
  };

  return (
    <>
      <Link to="/compte" className="mb-4 inline-block text-[15px] text-officine hover:underline">← Mes commandes</Link>
      {params.get('nouvelle') && c.statut === 'BROUILLON' && (
        <div className="apparait mb-5 rounded-2xl bg-conforme-soft px-5 py-4 text-conforme" role="status">
          <div className="font-semibold">Merci, votre commande est enregistrée.</div>
          Elle contient un produit sur ordonnance : notre équipe vérifie l’ordonnance, puis la facture apparaîtra ici.
        </div>
      )}
      {params.get('nouvelle') && c.statut === 'VALIDÉE' && (
        <div className="apparait mb-5 rounded-2xl bg-conforme-soft px-5 py-4 text-conforme" role="status">
          <div className="font-semibold">Merci, votre commande est confirmée.</div>
          Votre facture est disponible ci-contre. {c.mode_paiement_prevu === 'À_LA_LIVRAISON'
            ? 'Vous réglerez au livreur à la réception.'
            : c.reference_paiement_client ? 'Nous vérifions votre paiement ; le statut passera à « Payée ».' : 'Indiquez ci-contre le n° de votre transaction une fois le paiement fait.'}
        </div>
      )}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-[26px] font-semibold">{c.reference_commande}</h1>
        <StatutCommande statut={c.statut} />
        <span className="text-muted">passée le {date(c.date_commande)}</span>
      </div>

      {rang >= 0 && (
        <ol className="mb-8 grid grid-cols-3 gap-2" aria-label="Avancement">
          {ETAPES.map(([libelle], i) => (
            <li key={libelle} className="flex flex-col gap-2">
              <span className={cx('h-1.5 rounded-full', i <= rang ? 'bg-officine' : 'bg-line')} />
              <span className={cx('text-[13.5px]', i <= rang ? 'font-medium text-ink' : 'text-muted')}>{libelle}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full text-[15px]">
            <thead><tr className="border-b border-line text-left text-[13px] text-muted"><th className="p-3 font-medium">Produit</th><th className="p-3 text-right font-medium">Qté</th><th className="p-3 text-right font-medium">Prix</th><th className="p-3 text-right font-medium">Montant</th></tr></thead>
            <tbody>
              {c.lignes.map((l: any) => (
                <tr key={l.id_ligne ?? l.id_produit} className="border-b border-line last:border-0 align-top">
                  <td className="p-3">
                    <Link to={`/produits/${l.id_produit}`} className="font-medium hover:text-officine">{l.designation}</Link>
                    {l.lots.length > 0 && <div className="mt-0.5 text-[12.5px] text-muted">Lot{l.lots.length > 1 ? 's' : ''} {l.lots.map((x: any) => `${x.numero_lot} (péremption ${date(x.date_peremption)})`).join(', ')}</div>}
                  </td>
                  <td className="p-3 text-right tabular-nums">{l.quantite}</td>
                  <td className="p-3 text-right tabular-nums whitespace-nowrap">{prix(l.prix_unitaire)}</td>
                  <td className="p-3 text-right font-medium tabular-nums whitespace-nowrap">{prix(l.montant_ligne)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {c.livraison && <SuiviLivraison l={c.livraison} />}
        <Reclamations commande={c} onChange={async () => setData(await api.get(`/commandes/${c.id_commande}`))} />
        </div>

        <aside className="flex h-fit flex-col gap-4">
          <div className="rounded-2xl bg-paper p-5">
            <div className="flex justify-between"><span>Total</span><span className="font-semibold tabular-nums">{prix(c.facture?.montant_ttc ?? c.montant_total)}</span></div>
            {c.facture && <>
              <div className="flex justify-between text-[14.5px] text-muted"><span>Déjà réglé</span><span className="tabular-nums">{prix(c.montant_paye)}</span></div>
              <div className="flex justify-between text-[16px] font-semibold"><span>Reste à payer</span><span className={cx('tabular-nums', c.reste_a_payer > 0 ? 'text-vigilance' : 'text-conforme')}>{prix(c.reste_a_payer)}</span></div>
              <a className="btn btn-secondaire mt-3 w-full" href={`/api/boutique/commandes/${c.id_commande}/facture.pdf`} target="_blank" rel="noreferrer">Facture {c.facture.numero_facture} (PDF)</a>
            </>}
          </div>
          <div className="rounded-2xl border border-line p-5 text-[14.5px]">
            {c.adresse_livraison && <><div className="font-medium">Livraison</div><div className="mb-3 whitespace-pre-line text-muted">{c.adresse_livraison}{c.telephone_livraison && `\n${c.telephone_livraison}`}</div></>}
            <div className="font-medium">Paiement</div>
            <div className="text-muted">{MODES[c.mode_paiement_prevu] ?? '—'}{c.reference_paiement_client && <> · réf. <span className="font-mono">{c.reference_paiement_client}</span></>}</div>
            {c.reference_ordonnance && <><div className="mt-3 font-medium">Ordonnance</div><div className="text-muted">{c.reference_ordonnance} · {c.prescripteur}</div></>}
          </div>
          {!['ANNULÉE', 'PAYÉE'].includes(c.statut) && c.mode_paiement_prevu === 'À_LA_LIVRAISON' && !payerADistance && (
            <div className="flex flex-col gap-2 rounded-2xl border border-line p-5 text-[14.5px]">
              <div className="font-medium">Paiement à la livraison</div>
              <p className="text-muted">Rien à faire maintenant : vous réglez {prix(c.facture?.montant_ttc ?? c.montant_total)} au livreur, en espèces ou par Mobile Money, à la réception du colis.</p>
              <button type="button" className="self-start text-[13.5px] text-officine hover:underline" onClick={() => setPayerADistance(true)}>Je préfère payer maintenant par Mobile Money ou virement</button>
            </div>
          )}
          {!['ANNULÉE', 'PAYÉE'].includes(c.statut) && (c.mode_paiement_prevu !== 'À_LA_LIVRAISON' || payerADistance) && (
            <form className="flex flex-col gap-3 rounded-2xl border border-line p-5"
              onSubmit={(e) => { e.preventDefault(); agir('paiement', () => api.post(`/commandes/${c.id_commande}/paiement`, { mode, reference: ref })); }}>
              <div className="font-medium">{c.reference_paiement_client ? 'Corriger le paiement déclaré' : 'J’ai payé à distance'}</div>
              <div className="flex gap-2">
                {(['MOBILE_MONEY', 'VIREMENT'] as const).map((m) => (
                  <label key={m} className={cx('flex flex-1 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[14px]', mode === m ? 'border-officine bg-officine-soft/60' : 'border-line')}>
                    <input type="radio" className="accent-[#0f5c4c]" checked={mode === m} onChange={() => setMode(m)} />{MODES[m]}
                  </label>
                ))}
              </div>
              <Champ label={mode === 'MOBILE_MONEY' ? 'N° de transaction' : 'Référence du virement'}><input className="field font-mono" required value={ref} onChange={(e) => setRef(e.target.value)} /></Champ>
              <button className="btn btn-primaire" disabled={!!action}>{action === 'paiement' ? 'Envoi…' : 'Envoyer la référence'}</button>
              <p className="text-[13px] text-muted">Notre équipe vérifie la transaction avant de l’enregistrer : le statut passe alors à « Payée ».</p>
            </form>
          )}
          {erreurAction && <Erreur message={erreurAction} />}
          {c.statut === 'BROUILLON' && (
            <button className="btn btn-danger" disabled={!!action}
              onClick={() => agir('annuler', () => api.post(`/commandes/${c.id_commande}/annuler`))}>{action === 'annuler' ? 'Annulation…' : 'Annuler la commande'}</button>
          )}
        </aside>
      </div>
    </>
  );
}
