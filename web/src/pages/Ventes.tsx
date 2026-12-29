import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { useApi, useDebounce } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { date, dateHeure, montant, nombre } from '../lib/format';
import {
  Button, Champ, Chargement, Code, Definition, DemandeMotif, Erreur, Filtres, LotTag, Modal, PageHeader, Panel, Pastille, Recherche, Statut, TableWrap, Vide, useToast, cx,
} from '../components/ui';
import { PanneauLivraison, MOTIFS } from './Livraisons';

type FiltreVente = '' | 'BROUILLON' | 'VALIDÉE' | 'PARTIELLEMENT_PAYÉE' | 'PAYÉE' | 'ANNULÉE';
type FiltreCanal = '' | 'EN_LIGNE';

const CANAUX: Record<string, string> = { MAGASIN: 'Magasin', TELEPHONE: 'Téléphone', EMAIL: 'E-mail', LIVRAISON: 'Livraison', EN_LIGNE: 'En ligne' };
const libelleCanal = (c: string) => CANAUX[c] ?? c;
const MODES_PREVUS: Record<string, string> = { 'À_LA_LIVRAISON': 'À la livraison', MOBILE_MONEY: 'Mobile Money', VIREMENT: 'Virement' };

export function Ventes() {
  const [q, setQ] = useState('');
  const [params, setParams] = useSearchParams();
  const [statut, setStatut] = useState<FiltreVente>((params.get('statut') as FiltreVente) ?? '');
  const canal = (params.get('canal') === 'EN_LIGNE' ? 'EN_LIGNE' : '') as FiltreCanal;
  const setCanal = (c: FiltreCanal) => setParams(c ? { canal: c } : {}, { replace: true });
  // Arrivée depuis la pastille « Commandes en ligne » alors que la page est déjà ouverte
  const statutUrl = params.get('statut');
  useEffect(() => { if (statutUrl != null) setStatut(statutUrl as FiltreVente); }, [statutUrl]);
  const dq = useDebounce(q);
  const { data, erreur } = useApi<any[]>(`/ventes${qs({ q: dq, statut, canal })}`, [dq, statut, canal]);
  const { peut } = useAuth();
  const nav = useNavigate();
  return (
    <>
      <PageHeader titre="Ventes" sousTitre="Chaque ligne vendue est prélevée sur les lots qui périment en premier"
        actions={peut('VENDEUR') && <Button variante="primaire" onClick={() => nav('/ventes/nouvelle')}>Nouvelle vente</Button>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Recherche valeur={q} onChange={setQ} placeholder="Référence, facture ou client" />
        <Filtres<FiltreVente> valeur={statut} onChange={setStatut} options={[['', 'Toutes'], ['BROUILLON', canal ? 'À confirmer' : 'Brouillons'], ['VALIDÉE', 'À encaisser'], ['PARTIELLEMENT_PAYÉE', 'Payées en partie'], ['PAYÉE', 'Payées'], ['ANNULÉE', 'Annulées']]} />
        <Filtres<FiltreCanal> valeur={canal} onChange={setCanal} options={[['', 'Tous les canaux'], ['EN_LIGNE', 'Boutique en ligne']]} />
      </div>
      {erreur && <Erreur message={erreur} />}
      <Panel flush>
        {!data ? <Chargement /> : data.length === 0 ? <Vide>Aucune vente.</Vide> : (
          <TableWrap><table className="table-tp">
            <thead><tr><th>Référence</th><th>Date</th><th>Client</th><th>Canal</th><th>Facture</th><th>Statut</th><th className="num">Montant</th><th className="num">Reste dû</th></tr></thead>
            <tbody>{data.map((v) => {
              const reste = v.montant_ttc != null && !['ANNULÉE'].includes(v.statut) ? v.montant_ttc - v.montant_paye : null;
              return (
                <tr key={v.id_commande} className="cliquable" onClick={() => nav(`/ventes/${v.id_commande}`)}>
                  <td><Code>{v.reference_commande}</Code></td><td className="whitespace-nowrap text-muted">{dateHeure(v.date_commande)}</td>
                  <td><span className="block max-w-[220px] truncate">{v.client}</span></td><td className="text-[13px] text-muted">{v.canal === 'EN_LIGNE' ? <Pastille ton="info">En ligne</Pastille> : libelleCanal(v.canal)}</td>
                  <td><Code className="text-muted">{v.numero_facture ?? '—'}</Code></td><td><Statut valeur={v.statut} /></td>
                  <td className="num">{montant(v.montant_total)}</td><td className={cx('num', reste && reste > 0 ? 'font-medium text-vigilance' : 'text-muted')}>{reste ? montant(reste) : '—'}</td>
                </tr>
              );
            })}</tbody></table></TableWrap>
        )}
      </Panel>
    </>
  );
}

interface LigneV { id_produit: string; quantite: string; remise: string }

function ApercuFefo({ idProduit, quantite }: { idProduit: string; quantite: number }) {
  const dq = useDebounce(quantite, 300);
  const { data } = useApi(idProduit && dq > 0 ? `/ventes/fefo${qs({ produit: idProduit, quantite: dq })}` : null, [idProduit, dq]);
  if (!idProduit || !dq || !data) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1.5">
      {data.affectations.map((a: any) => (
        <span key={a.id_lot} className="inline-flex items-center gap-1.5 text-[12.5px]">
          <LotTag numero={a.numero_lot} compact /><span className="tabular-nums text-muted">× {a.quantite} · pér. {date(a.date_peremption)}</span>
        </span>
      ))}
      {data.manquant > 0 && <span className="text-[12.5px] font-medium text-alerte">Il manque {data.manquant} unité(s) : {data.disponible} vendable(s)</span>}
    </div>
  );
}

export function VenteForm() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const { data: clients } = useApi<any[]>('/clients');
  const { data: produits } = useApi<any[]>('/produits?actif=true');
  const { data: existant } = useApi(id ? `/ventes/${id}` : null, [id]);
  const [idClient, setIdClient] = useState(sp.get('client') ?? '');
  const [canal, setCanal] = useState('MAGASIN');
  const [ordo, setOrdo] = useState('');
  const [prescripteur, setPrescripteur] = useState('');
  const [lignes, setLignes] = useState<LigneV[]>([{ id_produit: '', quantite: '1', remise: '' }]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState<null | 'brouillon' | 'valider'>(null);

  useEffect(() => {
    if (!existant) return;
    setIdClient(existant.id_client ? String(existant.id_client) : '');
    setCanal(existant.canal); setOrdo(existant.reference_ordonnance ?? ''); setPrescripteur(existant.prescripteur ?? '');
    setLignes(existant.lignes.map((l: any) => ({ id_produit: String(l.id_produit), quantite: String(l.quantite), remise: l.remise ? String(l.remise) : '' })));
  }, [existant]);

  const parId = useMemo(() => new Map((produits ?? []).map((p) => [String(p.id_produit), p])), [produits]);
  const client = clients?.find((c) => String(c.id_client) === idClient);
  const pro = client?.type_client === 'B2B' && !!client.numero_agrement && client.agrement_verifie !== false;
  const besoinOrdo = !pro && lignes.some((l) => parId.get(l.id_produit)?.sur_ordonnance);
  const reserve = !pro && lignes.some((l) => ['STUPEFIANT', 'PSYCHOTROPE'].includes((parId.get(l.id_produit)?.classe_reglementaire ?? '').toUpperCase()));
  const totalLigne = (l: LigneV) => Math.max(0, Number(l.quantite || 0) * (parId.get(l.id_produit)?.prix_vente ?? 0) - Number(l.remise || 0));
  const total = lignes.reduce((a, l) => a + totalLigne(l), 0);
  const maj = (i: number, k: keyof LigneV, v: string) => setLignes((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));

  const enregistrer = async (valider: boolean) => {
    setEnvoi(valider ? 'valider' : 'brouillon'); setErreur(null);
    const body = {
      id_client: idClient ? Number(idClient) : null, canal, reference_ordonnance: ordo || null, prescripteur: prescripteur || null,
      lignes: lignes.filter((l) => l.id_produit).map((l) => ({ id_produit: Number(l.id_produit), quantite: Number(l.quantite), remise: Number(l.remise || 0) })),
    };
    try {
      const v = id ? await api.put(`/ventes/${id}`, body) : await api.post('/ventes', body);
      if (valider) {
        try {
          await api.post(`/ventes/${v.id_commande}/valider`);
          toast(`Vente ${v.reference_commande} validée, facture émise`);
        } catch (e: any) {
          toast(`Brouillon ${v.reference_commande} enregistré, mais non validé : ${e.message}`, 'erreur');
        }
      } else toast(`Brouillon ${v.reference_commande} enregistré`);
      nav(`/ventes/${v.id_commande}`);
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(null); }
  };

  return (
    <>
      <PageHeader retour={<Link to="/ventes" className="text-officine hover:underline">Ventes</Link>} titre={id ? `Modifier ${existant?.reference_commande ?? ''}` : 'Nouvelle vente'}
        sousTitre="Les prix viennent du référentiel. Les lots sont choisis automatiquement : celui qui périme en premier part en premier." />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel>
            <div className="grid gap-4 sm:grid-cols-3">
              <Champ label="Client" className="sm:col-span-2" aide={client ? (pro ? `Officine agréée ${client.numero_agrement}` : client.type_client === 'B2B' ? (client.numero_agrement ? 'Agrément déclaré, à vérifier sur la fiche client' : 'Professionnel sans numéro d’agrément') : 'Particulier') : 'Laisser vide pour un client comptoir'}>
                <select className="field" value={idClient} onChange={(e) => setIdClient(e.target.value)}>
                  <option value="">Client comptoir</option>
                  {clients?.filter((c) => c.compte_actif).map((c) => <option key={c.id_client} value={c.id_client}>{c.code_client} · {c.libelle}</option>)}
                </select>
              </Champ>
              <Champ label="Canal">
                <select className="field" value={canal} onChange={(e) => setCanal(e.target.value)}>
                  <option value="MAGASIN">Magasin</option><option value="TELEPHONE">Téléphone</option><option value="EMAIL">E-mail</option><option value="LIVRAISON">Livraison</option>{canal === 'EN_LIGNE' && <option value="EN_LIGNE">En ligne</option>}
                </select>
              </Champ>
            </div>
          </Panel>

          <Panel titre="Produits" flush>
            <ul className="divide-y divide-line">
              {lignes.map((l, i) => {
                const p = parId.get(l.id_produit);
                return (
                  <li key={i} className="px-4 py-3">
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_90px_110px_120px_28px] sm:items-end">
                      <Champ label="Produit">
                        <select className="field" value={l.id_produit} onChange={(e) => maj(i, 'id_produit', e.target.value)}>
                          <option value="">Choisir un produit…</option>
                          {produits?.map((x) => <option key={x.id_produit} value={x.id_produit} disabled={x.stock_utilisable <= 0}>{x.code_produit} · {x.designation} ({x.stock_utilisable} dispo.)</option>)}
                        </select>
                      </Champ>
                      <Champ label="Quantité"><input className="field text-right" type="number" min={1} value={l.quantite} onChange={(e) => maj(i, 'quantite', e.target.value)} /></Champ>
                      <Champ label="Remise"><input className="field text-right" type="number" min={0} step="0.01" value={l.remise} onChange={(e) => maj(i, 'remise', e.target.value)} /></Champ>
                      <div className="flex h-9 flex-col justify-end text-right">
                        <span className="text-[12px] text-muted">{p ? `${montant(p.prix_vente)} l’unité` : ''}</span>
                        <span className="font-semibold tabular-nums">{montant(totalLigne(l))}</span>
                      </div>
                      <button className="h-9 rounded text-muted hover:bg-sunken hover:text-alerte disabled:opacity-30" aria-label="Retirer" disabled={lignes.length === 1} onClick={() => setLignes(lignes.filter((_, j) => j !== i))}>×</button>
                    </div>
                    {p && (p.sur_ordonnance || p.classe_reglementaire) && (
                      <div className="mt-1.5 flex gap-2">{p.sur_ordonnance && <Pastille ton="info">Ordonnance</Pastille>}{p.classe_reglementaire && <Pastille ton="alerte">{p.classe_reglementaire.toLowerCase()}</Pastille>}</div>
                    )}
                    <ApercuFefo idProduit={l.id_produit} quantite={Number(l.quantite || 0)} />
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-line px-4 py-2.5"><Button petit variante="discret" onClick={() => setLignes([...lignes, { id_produit: '', quantite: '1', remise: '' }])}>Ajouter un produit</Button></div>
          </Panel>

          {(besoinOrdo || ordo) && (
            <Panel titre="Ordonnance">
              <p className="mb-3 text-[13px] text-muted">Cette vente contient un produit délivré sur ordonnance à un client non agréé : la référence de l’ordonnance et le prescripteur sont vérifiés à la validation.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Champ label="Référence de l’ordonnance"><input className="field font-mono" value={ordo} onChange={(e) => setOrdo(e.target.value)} /></Champ>
                <Champ label="Prescripteur"><input className="field" value={prescripteur} onChange={(e) => setPrescripteur(e.target.value)} /></Champ>
              </div>
            </Panel>
          )}
        </div>

        <aside className="xl:sticky xl:top-20 xl:self-start">
          <Panel titre="Récapitulatif">
            <Definition items={[['Client', client?.libelle ?? 'Client comptoir'], ['Lignes', lignes.filter((l) => l.id_produit).length], ['Remises', montant(lignes.reduce((a, l) => a + Number(l.remise || 0), 0))]]} />
            <div className="mt-4 flex items-baseline justify-between border-t border-line pt-3">
              <span className="text-muted">Total</span><span className="text-[24px] font-semibold tabular-nums">{montant(total)}</span>
            </div>
            {reserve && <div className="mt-3"><Erreur message="Un produit stupéfiant ou psychotrope ne peut être vendu qu’à une officine agréée." /></div>}
            {erreur && <div className="mt-3"><Erreur message={erreur} /></div>}
            <div className="mt-4 flex flex-col gap-2">
              <Button variante="primaire" chargement={envoi === 'valider'} disabled={!!envoi || reserve} onClick={() => enregistrer(true)}>Valider la vente et facturer</Button>
              <Button chargement={envoi === 'brouillon'} disabled={!!envoi} onClick={() => enregistrer(false)}>Enregistrer le brouillon</Button>
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}

export function VenteDetail() {
  const { id } = useParams();
  const { data: v, erreur, recharger } = useApi(`/ventes/${id}`, [id]);
  const [annulation, setAnnulation] = useState(false);
  const [paiement, setPaiement] = useState(false);
  const [annulPaiement, setAnnulPaiement] = useState<any | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const { peut } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  if (erreur) return <Erreur message={erreur} />;
  if (!v) return <Chargement />;
  const valider = async () => {
    setEnvoi(true);
    try { await api.post(`/ventes/${v.id_commande}/valider`); toast('Vente validée, facture émise'); recharger(); } catch (e: any) { toast(e.message, 'erreur'); } finally { setEnvoi(false); }
  };
  const encaissable = v.facture && ['VALIDÉE', 'PARTIELLEMENT_PAYÉE'].includes(v.statut);

  return (
    <>
      <PageHeader retour={<Link to="/ventes" className="text-officine hover:underline">Ventes</Link>}
        titre={<span className="flex items-center gap-3"><Code className="text-[22px] font-semibold">{v.reference_commande}</Code><Statut valeur={v.statut} /></span>}
        sousTitre={v.id_client ? <Link to={`/clients/${v.id_client}`} className="hover:underline">{v.client}</Link> : 'Client comptoir'}
        actions={<>
          {['BROUILLON', 'VALIDÉE'].includes(v.statut) && peut('VENDEUR', 'RESPONSABLE') && <Button variante="danger" onClick={() => setAnnulation(true)}>Annuler la vente</Button>}
          {v.statut === 'BROUILLON' && peut('VENDEUR') && <Button onClick={() => nav(`/ventes/${v.id_commande}/modifier`)}>Modifier</Button>}
          {v.statut === 'BROUILLON' && peut('VENDEUR') && <Button variante="primaire" chargement={envoi} onClick={valider}>Valider et facturer</Button>}
          {v.facture && <a href={`/api/ventes/${v.id_commande}/facture.pdf`} target="_blank" rel="noreferrer"><Button>Facture PDF</Button></a>}
          {encaissable && peut('COMPTABLE') && <Button variante="primaire" onClick={() => setPaiement(true)}>Enregistrer un paiement</Button>}
        </>} />

      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Panel titre="Vente">
          <Definition items={[['Date', dateHeure(v.date_commande)], ['Vendeur', v.vendeur_nom || v.vendeur], ['Canal', libelleCanal(v.canal)],
            ['Client', v.code_client ? <><Code>{v.code_client}</Code> {v.client}</> : 'Client comptoir'], ['Agrément', v.numero_agrement && <Code>{v.numero_agrement}</Code>],
            ['Ordonnance', v.reference_ordonnance ? `${v.reference_ordonnance} · ${v.prescripteur ?? ''}` : null]]} />
        </Panel>
        <Panel titre="Facture">
          {!v.facture ? <p className="text-muted">La facture est émise à la validation de la vente.</p> : (
            <Definition items={[['Numéro', <Code>{v.facture.numero_facture}</Code>], ['Statut', <Statut valeur={v.facture.statut} />], ['Total HT', montant(v.facture.montant_ht)],
              ['TVA', `${v.facture.taux_tva} %`], ['Total TTC', <strong>{montant(v.facture.montant_ttc)}</strong>]]} />
          )}
        </Panel>
        <Panel titre="Encaissement">
          <div className="text-[13px] text-muted">Reste à payer</div>
          <div className={cx('text-[28px] font-semibold leading-tight tabular-nums', v.reste_a_payer > 0 ? 'text-vigilance' : 'text-conforme')}>{montant(v.reste_a_payer)}</div>
          <div className="mb-3 text-[13px] text-muted">{montant(v.montant_paye)} déjà payé</div>
          {v.paiements.length > 0 && (
            <ul className="divide-y divide-line border-t border-line text-[13px]">
              {v.paiements.map((p: any) => (
                <li key={p.id_paiement} className="py-1.5">
                  <div className={cx('flex justify-between gap-2', p.statut === 'ANNULÉ' && 'text-muted line-through')}>
                    <span><Code className="text-muted">{p.reference_paiement}</Code> · {p.mode.replace('_', ' ').toLowerCase()} · {date(p.date_paiement)}</span>
                    <span className="tabular-nums">{montant(p.montant)}</span>
                  </div>
                  {p.statut === 'ANNULÉ'
                    ? <div className="text-[12.5px] text-muted">Annulé le {date(p.date_annulation)} : {p.motif_annulation}</div>
                    : peut('RESPONSABLE') && v.statut !== 'ANNULÉE' && <button className="appui text-[12.5px] text-alerte hover:underline" onClick={() => setAnnulPaiement(p)}>Annuler ce paiement</button>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {v.canal === 'EN_LIGNE' && (
        <Panel titre="Commande passée sur la boutique en ligne" className="mb-5">
          <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
            <Definition items={[['Livrer à', <span className="whitespace-pre-line">{v.adresse_livraison}</span>], ['Téléphone', v.telephone_livraison],
              ['Note du client', v.note_client]]} />
            <Definition items={[['Paiement prévu', v.mode_paiement_prevu && MODES_PREVUS[v.mode_paiement_prevu]],
              ['Réf. déclarée', v.reference_paiement_client ? <><Code>{v.reference_paiement_client}</Code> <span className="text-[12.5px] text-muted">le {dateHeure(v.date_declaration_paiement)}</span></> : null]]} />
          </div>
          {v.statut === 'BROUILLON' && <p className="mt-3 text-[13px] text-muted">Vérifiez la commande (et l’ordonnance s’il y a lieu), puis « Valider et facturer » : les lots sont prélevés en FEFO et le client voit sa commande confirmée.</p>}
          {v.reference_paiement_client && encaissable && <p className="mt-3 text-[13px] text-vigilance">Le client déclare avoir payé : le comptable contrôle la transaction chez l’opérateur avant d’enregistrer le paiement.</p>}
        </Panel>
      )}

      <PanneauLivraison vente={v} onChange={recharger} />
      {v.reclamations?.length > 0 && (
        <Panel titre="Réclamations" className="mb-5" flush>
          <TableWrap><table className="table-tp">
            <thead><tr><th>Réclamation</th><th>Date</th><th>Motif</th><th>Statut</th><th className="num">Avoir</th></tr></thead>
            <tbody>{v.reclamations.map((r: any) => (
              <tr key={r.id_reclamation} className="cliquable" onClick={() => nav(`/reclamations/${r.id_reclamation}`)}>
                <td><Code>{r.reference}</Code></td><td className="text-muted">{dateHeure(r.date_creation)}</td><td className="text-[13px]">{MOTIFS[r.motif]}</td>
                <td><Statut valeur={r.statut} /></td><td className="num">{r.montant_avoir != null ? montant(r.montant_avoir) : '—'}</td>
              </tr>
            ))}</tbody>
          </table></TableWrap>
        </Panel>
      )}

      <Panel titre="Produits et lots prélevés" flush>
        <TableWrap><table className="table-tp">
          <thead><tr><th>Produit</th><th>Lots (FEFO)</th><th className="num">Quantité</th><th className="num">Prix unitaire</th><th className="num">Remise</th><th className="num">Montant</th></tr></thead>
          <tbody>{v.lignes.map((l: any) => (
            <tr key={l.id_ligne}>
              <td><div className="max-w-[300px] truncate">{l.designation}</div><Code className="text-[11.5px] text-muted">{l.code_produit}</Code></td>
              <td>{l.lots.length === 0 ? <span className="text-[13px] text-muted">{v.statut === 'BROUILLON' ? 'Attribués à la validation' : '—'}</span> : (
                <div className="flex flex-col gap-1">{l.lots.map((x: any) => (
                  <Link key={x.id_lot} to={`/lots/${x.id_lot}`} className="inline-flex items-center gap-1.5 text-[12.5px]"><LotTag numero={x.numero_lot} compact /><span className="tabular-nums text-muted">× {x.quantite}</span></Link>
                ))}</div>
              )}</td>
              <td className="num">{nombre(l.quantite)}</td><td className="num">{montant(l.prix_unitaire)}</td><td className="num text-muted">{l.remise ? montant(l.remise) : '—'}</td><td className="num font-medium">{montant(l.montant_ligne)}</td>
            </tr>))}
          </tbody>
          <tfoot><tr><td colSpan={5} className="num !border-0 text-muted">Total</td><td className="num !border-0 text-[16px] font-semibold">{montant(v.montant_total)}</td></tr></tfoot>
        </table></TableWrap>
      </Panel>

      <DemandeMotif ouvert={annulation} onClose={() => setAnnulation(false)} titre={`Annuler ${v.reference_commande}`} action="Annuler la vente" variante="danger"
        description={v.statut === 'VALIDÉE' ? 'Les unités reviennent dans leurs lots par des mouvements de retour, et la facture est annulée. L’historique des sorties reste visible.' : 'Le brouillon reste dans l’historique avec le statut Annulée.'}
        onConfirm={async (motif) => { await api.post(`/ventes/${v.id_commande}/annuler`, { motif }); toast('Vente annulée'); recharger(); }} />
      <PaiementModal ouvert={paiement} onClose={() => setPaiement(false)} vente={v} onSaved={() => recharger()} />
      <DemandeMotif ouvert={!!annulPaiement} onClose={() => setAnnulPaiement(null)} titre={`Annuler le paiement ${annulPaiement?.reference_paiement ?? ''}`}
        action="Annuler le paiement" variante="danger"
        description="Le paiement reste visible, barré, avec votre motif ; le reste à payer est recalculé. Le comptable ressaisit ensuite le bon montant."
        onConfirm={async (motif) => { await api.post(`/paiements/${annulPaiement.id_paiement}/annuler`, { motif }); toast('Paiement annulé'); recharger(); }} />
    </>
  );
}

function PaiementModal({ ouvert, onClose, vente, onSaved }: { ouvert: boolean; onClose: () => void; vente: any; onSaved: () => void }) {
  const [montantSaisi, setMontant] = useState('');
  const [mode, setMode] = useState('ESPÈCES');
  const [ref, setRef] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (!ouvert) return;
    // Commande en ligne : on reprend le mode et la référence déclarés par le client.
    const declare = vente.reference_paiement_client && ['MOBILE_MONEY', 'VIREMENT'].includes(vente.mode_paiement_prevu);
    setMontant(String(vente.reste_a_payer)); setMode(declare ? vente.mode_paiement_prevu : 'ESPÈCES'); setRef(declare ? vente.reference_paiement_client : ''); setErreur(null);
  }, [ouvert, vente.reste_a_payer, vente.mode_paiement_prevu, vente.reference_paiement_client]);
  const enregistrer = async () => {
    setEnvoi(true); setErreur(null);
    try {
      const p = await api.post('/paiements', { id_facture: vente.facture.id_facture, montant: Number(montantSaisi), mode, reference_externe: ref || null });
      toast(`Paiement ${p.reference_paiement} enregistré`); onSaved(); onClose();
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };
  return (
    <Modal titre="Enregistrer un paiement" ouvert={ouvert} onClose={onClose}
      pied={<><Button onClick={onClose}>Annuler</Button><Button variante="primaire" chargement={envoi} onClick={enregistrer}>Enregistrer le paiement</Button></>}>
      <div className="flex flex-col gap-4">
        <p className="text-muted">Facture <Code>{vente.facture?.numero_facture}</Code> · reste à payer <strong className="text-ink">{montant(vente.reste_a_payer)}</strong></p>
        <Champ label="Montant"><input className="field text-right text-[16px]" type="number" min={0} step="0.01" value={montantSaisi} onChange={(e) => setMontant(e.target.value)} /></Champ>
        <Champ label="Mode">
          <select className="field" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="ESPÈCES">Espèces</option><option value="MOBILE_MONEY">Mobile Money</option><option value="VIREMENT">Virement</option><option value="CARTE">Carte</option><option value="AUTRE">Autre</option>
          </select>
        </Champ>
        {mode !== 'ESPÈCES' && <Champ label="N° de transaction" aide="Saisi manuellement : le paiement n’est pas relié à l’opérateur dans cette version"><input className="field font-mono" value={ref} onChange={(e) => setRef(e.target.value)} /></Champ>}
        {erreur && <Erreur message={erreur} />}
      </div>
    </Modal>
  );
}

type Mode = '' | 'ESPÈCES' | 'MOBILE_MONEY' | 'VIREMENT' | 'CARTE';

/** Paiements déclarés par les clients de la boutique : le comptable confirme en un clic, ou rejette. */
function PaiementsDeclares({ onChange }: { onChange: () => void }) {
  const { data, recharger } = useApi<any[]>('/paiements/declares');
  const toast = useToast();
  const nav = useNavigate();
  const [envoi, setEnvoi] = useState<number | null>(null);
  const [rejet, setRejet] = useState<any>(null);
  if (!data || data.length === 0) return null;
  const confirmer = async (d: any) => {
    setEnvoi(d.id_commande);
    try {
      await api.post('/paiements', { id_facture: d.id_facture, montant: d.reste, mode: d.mode === 'VIREMENT' ? 'VIREMENT' : 'MOBILE_MONEY', reference_externe: d.reference });
      toast(`Paiement de ${d.reference_commande} enregistré`);
      recharger(); onChange();
    } catch (e: any) { toast(e.message, 'erreur'); } finally { setEnvoi(null); }
  };
  return (
    <Panel titre={`Paiements déclarés à vérifier (${data.length})`} className="mb-4">
      <p className="mb-3 text-[13px] text-muted">Vérifiez sur le relevé Mobile Money ou bancaire que la somme est bien arrivée, puis confirmez. Une référence introuvable se rejette : le client pourra en saisir une autre.</p>
      <TableWrap><table className="table-tp">
        <thead><tr><th>Déclaré le</th><th>Vente</th><th>Client</th><th>Mode</th><th>Transaction</th><th className="num">À encaisser</th><th /></tr></thead>
        <tbody>{data.map((d) => (
          <tr key={d.id_commande}>
            <td className="whitespace-nowrap text-muted">{dateHeure(d.date_declaration_paiement)}</td>
            <td><button className="appui text-officine hover:underline" onClick={() => nav(`/ventes/${d.id_commande}`)}><Code>{d.reference_commande}</Code></button></td>
            <td><span className="block max-w-[200px] truncate">{d.client}</span></td>
            <td className="text-[13px]">{d.mode === 'VIREMENT' ? 'Virement' : 'Mobile Money'}</td>
            <td><Code>{d.reference}</Code></td>
            <td className="num font-medium">{montant(d.reste)}</td>
            <td className="whitespace-nowrap text-right">
              <Button variante="primaire" chargement={envoi === d.id_commande} onClick={() => confirmer(d)}>Confirmer</Button>{' '}
              <Button onClick={() => setRejet(d)}>Rejeter</Button>
            </td>
          </tr>))}
        </tbody></table></TableWrap>
      <DemandeMotif ouvert={!!rejet} onClose={() => setRejet(null)} titre={`Rejeter la référence ${rejet?.reference ?? ''}`} action="Rejeter" variante="danger"
        description="Aucun paiement n'est enregistré. La référence est effacée de la commande et le client peut en déclarer une autre."
        onConfirm={async (motif) => { await api.post(`/paiements/declares/${rejet.id_commande}/rejeter`, { motif }); toast('Référence rejetée'); recharger(); }} />
    </Panel>
  );
}

/** Argent encaissé à la livraison : le comptable confirme ce que le livreur lui remet (montant réellement reçu). */
function RemisesLivreurs({ onChange }: { onChange: () => void }) {
  const { data, recharger } = useApi<any[]>('/encaissements-livreurs');
  const toast = useToast();
  const [recu, setRecu] = useState<Record<number, string>>({});
  const [envoi, setEnvoi] = useState<number | null>(null);
  if (!data || data.length === 0) return null;
  const total = data.reduce((a, d) => a + Number(d.montant_encaisse), 0);
  const confirmer = async (d: any) => {
    setEnvoi(d.id_livraison);
    try {
      const m = recu[d.id_livraison];
      await api.post(`/encaissements-livreurs/${d.id_livraison}/confirmer`, m !== undefined && m !== '' ? { montant: Number(m) } : {});
      toast(`Paiement de ${d.reference_commande} enregistré`);
      recharger(); onChange();
    } catch (e: any) { toast(e.message, 'erreur'); } finally { setEnvoi(null); }
  };
  return (
    <Panel titre={`À recevoir des livreurs (${data.length} · ${montant(total)})`} className="mb-4">
      <p className="mb-3 text-[13px] text-muted">Quand le livreur vous remet l’argent, comptez-le et confirmez. Si la somme reçue diffère, corrigez le montant : l’écart est inscrit au journal.</p>
      <TableWrap><table className="table-tp">
        <thead><tr><th>Livreur</th><th>Livrée le</th><th>Vente</th><th>Client</th><th>Mode</th><th className="num">Déclaré</th><th className="num">Reçu</th><th /></tr></thead>
        <tbody>{data.map((d) => (
          <tr key={d.id_livraison}>
            <td className="font-medium">{d.livreur}</td>
            <td className="whitespace-nowrap text-muted">{dateHeure(d.date_livraison)}</td>
            <td><Link className="text-officine hover:underline" to={`/ventes/${d.id_commande}`}><Code>{d.reference_commande}</Code></Link></td>
            <td><span className="block max-w-[180px] truncate">{d.client}</span></td>
            <td className="text-[13px]">{d.mode_encaissement === 'ESPÈCES' ? 'Espèces' : 'Mobile Money'}</td>
            <td className="num">{montant(d.montant_encaisse)}</td>
            <td className="num"><input className="field w-28 text-right tabular-nums" inputMode="decimal" aria-label="Montant reçu" placeholder={String(d.montant_encaisse)}
              value={recu[d.id_livraison] ?? ''} onChange={(e) => setRecu({ ...recu, [d.id_livraison]: e.target.value })} /></td>
            <td className="text-right"><Button variante="primaire" chargement={envoi === d.id_livraison} onClick={() => confirmer(d)}>Confirmer</Button></td>
          </tr>))}
        </tbody></table></TableWrap>
    </Panel>
  );
}

export function Paiements() {
  const { peut } = useAuth();
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<Mode>('');
  const dq = useDebounce(q);
  const { data, erreur, recharger } = useApi<any[]>(`/paiements${qs({ q: dq, mode })}`, [dq, mode]);
  const nav = useNavigate();
  const total = (data ?? []).filter((p) => p.statut === 'VALIDÉ').reduce((a, p) => a + p.montant, 0);
  return (
    <>
      <PageHeader titre="Paiements" sousTitre={data ? `${data.length} paiement(s) · ${montant(total)} encaissés` : undefined} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Recherche valeur={q} onChange={setQ} placeholder="Référence, facture, vente, n° de transaction" />
        <Filtres<Mode> valeur={mode} onChange={setMode} options={[['', 'Tous'], ['ESPÈCES', 'Espèces'], ['MOBILE_MONEY', 'Mobile Money'], ['VIREMENT', 'Virement'], ['CARTE', 'Carte']]} />
      </div>
      {peut('COMPTABLE') && <RemisesLivreurs onChange={recharger} />}
      {peut('COMPTABLE') && <PaiementsDeclares onChange={recharger} />}
      {erreur && <Erreur message={erreur} />}
      <Panel flush>
        {!data ? <Chargement /> : data.length === 0 ? <Vide>Aucun paiement.</Vide> : (
          <TableWrap><table className="table-tp">
            <thead><tr><th>Référence</th><th>Date</th><th>Facture</th><th>Vente</th><th>Client</th><th>Mode</th><th>Transaction</th><th>Statut</th><th className="num">Montant</th></tr></thead>
            <tbody>{data.map((p) => (
              <tr key={p.id_paiement} className="cliquable" onClick={() => nav(`/ventes/${p.id_commande}`)}>
                <td><Code>{p.reference_paiement}</Code></td><td className="whitespace-nowrap text-muted">{dateHeure(p.date_paiement)}</td><td><Code className="text-muted">{p.numero_facture}</Code></td>
                <td><Code className="text-muted">{p.reference_commande}</Code></td><td><span className="block max-w-[200px] truncate">{p.client}</span></td>
                <td className="text-[13px]">{p.mode.replace('_', ' ').charAt(0) + p.mode.replace('_', ' ').slice(1).toLowerCase()}</td>
                <td><Code className="text-muted">{p.reference_externe ?? '—'}</Code></td><td><Statut valeur={p.statut} /></td>
                <td className={cx('num font-medium', p.statut === 'ANNULÉ' && 'text-muted line-through')}>{montant(p.montant)}</td>
              </tr>))}
            </tbody></table></TableWrap>
        )}
      </Panel>
    </>
  );
}
