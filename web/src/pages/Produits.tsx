import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, qs } from '../lib/api';
import { useApi, useDebounce } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { date, montant, nombre } from '../lib/format';
import {
  Button, Champ, Chargement, Code, Definition, Erreur, LotTag, Modal, PageHeader, Panel, Pastille, Recherche, Statut, TableWrap, Vide, useToast, cx,
} from '../components/ui';

export function JaugeStock({ stock, seuil }: { stock: number; seuil: number }) {
  const ref = Math.max(seuil * 3, 1);
  const pct = Math.min(100, (stock / ref) * 100);
  const ton = stock === 0 ? 'bg-alerte' : stock <= seuil ? 'bg-vigilance' : 'bg-conforme';
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative h-1.5 w-16 rounded-full bg-sunken" aria-hidden>
        <span className={cx('absolute inset-y-0 left-0 rounded-full', ton)} style={{ width: `${Math.max(pct, stock > 0 ? 4 : 0)}%` }} />
        <span className="absolute -top-0.5 h-2.5 w-px bg-ink/40" style={{ left: `${(seuil / ref) * 100}%` }} title={`Seuil ${seuil}`} />
      </span>
      <span className={cx('tabular-nums', stock === 0 ? 'font-semibold text-alerte' : stock <= seuil ? 'font-semibold text-vigilance' : '')}>{nombre(stock)}</span>
    </span>
  );
}

export function Produits() {
  const [q, setQ] = useState('');
  const [categorie, setCategorie] = useState('');
  const dq = useDebounce(q);
  const { data, erreur, recharger } = useApi<any[]>(`/produits${qs({ q: dq, categorie })}`, [dq, categorie]);
  const { data: categories } = useApi<any[]>('/categories');
  const [creation, setCreation] = useState(false);
  const { peut } = useAuth();
  const nav = useNavigate();

  return (
    <>
      <PageHeader
        titre="Produits"
        sousTitre="Référentiel des médicaments et stock vendable par produit"
        actions={peut('RESPONSABLE_ACHATS') && <Button variante="primaire" onClick={() => setCreation(true)}>Nouveau produit</Button>}
      />
      <div className="mb-3 flex flex-wrap gap-2">
        <Recherche valeur={q} onChange={setQ} placeholder="Code, désignation, DCI ou GTIN" />
        <select className="field w-auto" value={categorie} onChange={(e) => setCategorie(e.target.value)} aria-label="Catégorie">
          <option value="">Toutes les catégories</option>
          {categories?.map((c) => <option key={c.id_categorie} value={c.id_categorie}>{c.code_categorie} · {c.libelle}</option>)}
        </select>
      </div>
      {erreur && <Erreur message={erreur} />}
      <Panel flush>
        {!data ? <Chargement /> : data.length === 0 ? <Vide>Aucun produit ne correspond à cette recherche.</Vide> : (
          <TableWrap>
            <table className="table-tp">
              <thead>
                <tr><th>Code</th><th>Désignation</th><th>Catégorie</th><th>Stock vendable</th><th>Lots</th><th>Prochaine péremption</th><th className="num">Prix de vente</th></tr>
              </thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id_produit} className={cx('cliquable', !p.actif && 'opacity-55')} onClick={() => nav(`/produits/${p.id_produit}`)}>
                    <td><Code>{p.code_produit}</Code></td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="max-w-[320px] truncate">{p.designation}</span>
                        {p.sur_ordonnance && <Pastille ton="info">Ordonnance</Pastille>}
                        {p.classe_reglementaire && <Pastille ton="alerte">{p.classe_reglementaire.toLowerCase()}</Pastille>}
                        {!p.actif && <Pastille>Désactivé</Pastille>}
                      </div>
                    </td>
                    <td className="text-muted">{p.categorie}</td>
                    <td><JaugeStock stock={p.stock_utilisable} seuil={p.seuil_min} /></td>
                    <td className="tabular-nums text-muted">{p.nb_lots}</td>
                    <td className="text-muted">{date(p.prochaine_peremption)}</td>
                    <td className="num">{montant(p.prix_vente)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Panel>
      <ProduitForm ouvert={creation} onClose={() => setCreation(false)} onSaved={(p) => { recharger(); nav(`/produits/${p.id_produit}`); }} />
    </>
  );
}

const vide = {
  designation: '', dci: '', segment_mole: '', dosage_mg: '', id_categorie: '', id_forme: '', id_laboratoire: '', code_gtin: '', numero_amm: '',
  classe_reglementaire: '', sur_ordonnance: false, temperature_min: '', temperature_max: '', seuil_min: '0', seuil_reappro: '', stock_securite: '', prix_vente: '',
};

function ProduitForm({ ouvert, onClose, onSaved, produit }: { ouvert: boolean; onClose: () => void; onSaved: (p: any) => void; produit?: any }) {
  const [f, setF] = useState<any>(vide);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const { data: categories } = useApi<any[]>('/categories');
  const { data: formes } = useApi<any[]>('/formes');
  const { data: labos } = useApi<any[]>('/laboratoires');
  const toast = useToast();

  useEffect(() => {
    if (!ouvert) return;
    setErreur(null);
    setF(produit ? Object.fromEntries(Object.keys(vide).map((k) => [k, produit[k] ?? (typeof (vide as any)[k] === 'boolean' ? false : '')])) : vide);
  }, [ouvert, produit]);

  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const n = (v: any) => (v === '' || v == null ? null : Number(v));

  // Aperçu du code (le serveur reste seul à le générer)
  const cat = categories?.find((c) => String(c.id_categorie) === String(f.id_categorie));
  const forme = formes?.find((x) => String(x.id_forme) === String(f.id_forme));
  const mole = (f.segment_mole || (f.dci || f.designation)).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4).padEnd(4, 'X');
  const dose = f.dosage_mg ? String(f.dosage_mg).padStart(4, '0') : '0000';
  const apercu = cat && forme && (f.dci || f.designation) ? `${cat.code_categorie}-${mole}-${dose}-${forme.code_forme}` : null;

  const enregistrer = async () => {
    setEnvoi(true);
    setErreur(null);
    const body: any = {
      designation: f.designation, dci: f.dci || null, dosage_mg: n(f.dosage_mg), id_categorie: n(f.id_categorie), id_forme: n(f.id_forme),
      id_laboratoire: n(f.id_laboratoire), code_gtin: f.code_gtin || null, numero_amm: f.numero_amm || null, classe_reglementaire: f.classe_reglementaire || null,
      sur_ordonnance: f.sur_ordonnance, temperature_min: n(f.temperature_min), temperature_max: n(f.temperature_max), seuil_min: n(f.seuil_min) ?? 0,
      seuil_reappro: n(f.seuil_reappro), stock_securite: n(f.stock_securite), prix_vente: n(f.prix_vente) ?? 0,
    };
    try {
      const p = produit
        ? await api.put(`/produits/${produit.id_produit}`, body)
        : await api.post('/produits', { ...body, segment_mole: f.segment_mole || null });
      toast(produit ? 'Produit enregistré' : `Produit créé : ${p.code_produit}`);
      onSaved(p);
      onClose();
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };

  return (
    <Modal titre={produit ? `Modifier ${produit.code_produit}` : 'Nouveau produit'} ouvert={ouvert} onClose={onClose} large
      pied={<><Button onClick={onClose}>Annuler</Button><Button variante="primaire" chargement={envoi} onClick={enregistrer}>{produit ? 'Enregistrer' : 'Créer le produit'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ label="Désignation" className="sm:col-span-2"><input className="field" value={f.designation} onChange={set('designation')} /></Champ>
        <Champ label="DCI (molécule)"><input className="field" value={f.dci} onChange={set('dci')} /></Champ>
        <Champ label="Dosage (mg)" aide="Laisser vide si non précisé : segment 0000"><input className="field" type="number" min={0} max={9999} value={f.dosage_mg} onChange={set('dosage_mg')} /></Champ>
        <Champ label="Catégorie">
          <select className="field" value={f.id_categorie} onChange={set('id_categorie')}>
            <option value="">Choisir…</option>
            {categories?.filter((c) => c.actif).map((c) => <option key={c.id_categorie} value={c.id_categorie}>{c.code_categorie} · {c.libelle}</option>)}
          </select>
        </Champ>
        <Champ label="Forme">
          <select className="field" value={f.id_forme} onChange={set('id_forme')}>
            <option value="">Choisir…</option>
            {formes?.map((x) => <option key={x.id_forme} value={x.id_forme}>{x.code_forme} · {x.libelle}</option>)}
          </select>
        </Champ>
        {!produit && (
          <Champ label="Segment molécule (facultatif)" aide="4 lettres imposées, ex. ARLU pour Artéméther/Luméfantrine">
            <input className="field font-mono uppercase" maxLength={4} value={f.segment_mole} onChange={set('segment_mole')} />
          </Champ>
        )}
        <div className={cx('flex flex-col justify-end', produit && 'sm:col-span-2')}>
          <div className="rounded-md border border-dashed border-line-strong bg-paper px-3 py-2">
            <div className="text-[12px] text-muted">{produit ? 'Code produit (figé)' : 'Code qui sera attribué'}</div>
            <Code className="text-[15px] font-semibold">{produit ? produit.code_produit : apercu ?? '— complétez catégorie, forme et DCI'}</Code>
            {!produit && apercu && <div className="text-[11.5px] text-muted">Un suffixe -2, -3… est ajouté si ce code existe déjà.</div>}
          </div>
        </div>
        <Champ label="Laboratoire">
          <select className="field" value={f.id_laboratoire} onChange={set('id_laboratoire')}>
            <option value="">Aucun</option>
            {labos?.map((l) => <option key={l.id_laboratoire} value={l.id_laboratoire}>{l.nom}</option>)}
          </select>
        </Champ>
        <Champ label="GTIN fabricant"><input className="field font-mono" value={f.code_gtin} onChange={set('code_gtin')} inputMode="numeric" /></Champ>
        <Champ label="N° AMM"><input className="field" value={f.numero_amm} onChange={set('numero_amm')} /></Champ>
        <Champ label="Classe réglementaire" aide="STUPEFIANT ou PSYCHOTROPE : vente aux professionnels agréés uniquement">
          <input className="field" value={f.classe_reglementaire} onChange={set('classe_reglementaire')} />
        </Champ>
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" className="size-4 accent-officine" checked={f.sur_ordonnance} onChange={set('sur_ordonnance')} />
          Délivrance sur ordonnance
        </label>
        <Champ label="Température min. (°C)"><input className="field" type="number" step="0.1" value={f.temperature_min} onChange={set('temperature_min')} /></Champ>
        <Champ label="Température max. (°C)" aide="8 °C ou moins : rangement en zone froide obligatoire"><input className="field" type="number" step="0.1" value={f.temperature_max} onChange={set('temperature_max')} /></Champ>
        <Champ label="Seuil minimum"><input className="field" type="number" min={0} value={f.seuil_min} onChange={set('seuil_min')} /></Champ>
        <Champ label="Seuil de réapprovisionnement"><input className="field" type="number" min={0} value={f.seuil_reappro} onChange={set('seuil_reappro')} /></Champ>
        <Champ label="Stock de sécurité"><input className="field" type="number" min={0} value={f.stock_securite} onChange={set('stock_securite')} /></Champ>
        <Champ label="Prix de vente unitaire"><input className="field" type="number" min={0} step="0.01" value={f.prix_vente} onChange={set('prix_vente')} /></Champ>
      </div>
      {erreur && <div className="mt-4"><Erreur message={erreur} /></div>}
    </Modal>
  );
}

export function ProduitDetail() {
  const { id } = useParams();
  const { data: p, erreur, recharger } = useApi(`/produits/${id}`, [id]);
  const [edition, setEdition] = useState(false);
  const { peut } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  if (erreur) return <Erreur message={erreur} />;
  if (!p) return <Chargement />;

  const basculer = async () => {
    try { await api.put(`/produits/${p.id_produit}`, { actif: !p.actif }); toast(p.actif ? 'Produit désactivé' : 'Produit réactivé'); recharger(); }
    catch (e: any) { toast(e.message, 'erreur'); }
  };
  const lotsActifs = p.lots.filter((l: any) => l.quantite_disponible > 0);

  return (
    <>
      <PageHeader
        retour={<Link to="/produits" className="text-officine hover:underline">Produits</Link>}
        titre={p.designation}
        sousTitre={<span className="flex flex-wrap items-center gap-2"><Code>{p.code_produit}</Code>{p.sur_ordonnance && <Pastille ton="info">Ordonnance</Pastille>}{!p.actif && <Pastille>Désactivé</Pastille>}</span>}
        actions={peut('RESPONSABLE_ACHATS') && <>
          <Button onClick={basculer}>{p.actif ? 'Désactiver' : 'Réactiver'}</Button>
          <Button variante="primaire" onClick={() => setEdition(true)}>Modifier</Button>
        </>}
      />
      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Panel titre="Stock">
          <div className="text-[30px] font-semibold leading-none tabular-nums">{nombre(p.stock_utilisable)}</div>
          <div className="mt-1 text-muted">unités vendables · {nombre(p.stock_physique)} en stock physique</div>
          <div className="mt-4"><Definition items={[
            ['Seuil minimum', nombre(p.seuil_min)], ['Réappro. à', nombre(p.seuil_reappro)], ['Stock de sécurité', nombre(p.stock_securite)],
            ['Valeur', montant(p.valeur_stock)],
          ]} /></div>
        </Panel>
        <Panel titre="Fiche">
          <Definition items={[
            ['Catégorie', `${p.code_categorie} · ${p.categorie}`], ['Forme', `${p.code_forme} · ${p.forme}`], ['DCI', p.dci], ['Dosage', p.dosage_mg ? `${p.dosage_mg} mg` : 'Non précisé'],
            ['Laboratoire', p.laboratoire], ['GTIN', p.code_gtin && <Code>{p.code_gtin}</Code>], ['N° AMM', p.numero_amm],
          ]} />
        </Panel>
        <Panel titre="Conservation et vente">
          <Definition items={[
            ['Température', p.temperature_max != null ? `${p.temperature_min ?? '—'} à ${p.temperature_max} °C` : 'Ambiante'],
            ['Classe', p.classe_reglementaire ?? 'Aucune'], ['Ordonnance', p.sur_ordonnance ? 'Obligatoire' : 'Non'], ['Prix de vente', montant(p.prix_vente)],
            ['Créé le', date(p.date_creation)],
          ]} />
        </Panel>
      </div>

      <Panel titre={`Lots (${lotsActifs.length} en stock)`} flush className="mb-5">
        {p.lots.length === 0 ? <Vide>Aucun lot reçu pour ce produit.</Vide> : (
          <TableWrap>
            <table className="table-tp">
              <thead><tr><th>Lot</th><th>Lot fabricant</th><th>Statut</th><th>Emplacement</th><th className="num">Disponible</th><th className="num">Reçu</th><th className="num">Coût unitaire</th></tr></thead>
              <tbody>
                {p.lots.map((l: any, i: number) => (
                  <tr key={l.id_lot} className={cx('cliquable', l.quantite_disponible === 0 && 'opacity-55')} onClick={() => nav(`/lots/${l.id_lot}`)}>
                    <td>
                      <span className="flex items-center gap-2">
                        <LotTag numero={l.numero_lot} peremption={l.date_peremption} jours={l.jours_avant_peremption} />
                        {i === p.lots.findIndex((x: any) => x.utilisable) && <Pastille ton="officine">Prochain prélevé</Pastille>}
                      </span>
                    </td>
                    <td><Code className="text-muted">{l.numero_lot_fabricant ?? '—'}</Code></td>
                    <td><Statut valeur={l.statut} /></td>
                    <td><Code>{l.code_emplacement ?? '—'}</Code></td>
                    <td className="num">{nombre(l.quantite_disponible)}</td>
                    <td className="num text-muted">{nombre(l.quantite_initiale)}</td>
                    <td className="num text-muted">{montant(l.prix_achat_unitaire)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Panel>

      <Panel titre="Fournisseurs" flush>
        {p.fournisseurs.length === 0 ? <Vide>Aucun fournisseur associé. Associez-le depuis la fiche d’un fournisseur.</Vide> : (
          <TableWrap>
            <table className="table-tp">
              <thead><tr><th>Code</th><th>Fournisseur</th><th>Référence fournisseur</th><th className="num">Délai</th><th className="num">Prix d’achat de référence</th></tr></thead>
              <tbody>
                {p.fournisseurs.map((f: any) => (
                  <tr key={f.id_fournisseur} className="cliquable" onClick={() => nav(`/fournisseurs/${f.id_fournisseur}`)}>
                    <td><Code>{f.code_fournisseur}</Code></td><td>{f.raison_sociale}</td><td><Code className="text-muted">{f.reference_fournisseur ?? '—'}</Code></td>
                    <td className="num">{f.delai_livraison_jours != null ? `${f.delai_livraison_jours} j` : '—'}</td><td className="num">{montant(f.prix_achat_reference)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Panel>
      <ProduitForm ouvert={edition} onClose={() => setEdition(false)} onSaved={() => recharger()} produit={p} />
    </>
  );
}
