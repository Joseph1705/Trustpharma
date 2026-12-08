import { useState } from 'react';
import { api } from '../lib/api';
import { cx, dateHeure, prix } from '../lib/format';
import { Champ, Erreur } from './ui';

const ETAPES_LIVRAISON = [['EN_PRÉPARATION', 'En préparation'], ['EXPÉDIÉE', 'Expédiée'], ['LIVRÉE', 'Livrée']] as const;
const LIBELLES: Record<string, string> = { EN_PRÉPARATION: 'En préparation', EXPÉDIÉE: 'Expédiée', LIVRÉE: 'Livrée', ÉCHEC: 'Échec de livraison' };
export const MOTIFS: Record<string, string> = {
  ERREUR_PRÉPARATION: 'Erreur de préparation (mauvais produit ou quantité)',
  PRODUIT_ENDOMMAGÉ: 'Produit endommagé à la livraison',
  RAPPEL_LOT: 'Rappel de lot',
};
const STATUTS_RCL: Record<string, [string, string]> = {
  OUVERTE: ['En cours d’examen', 'bg-vigilance-soft text-vigilance'],
  ACCEPTÉE: ['Acceptée', 'bg-conforme-soft text-conforme'],
  REFUSÉE: ['Refusée', 'bg-paper text-muted'],
};

/** Suivi du colis : étapes, code à donner au livreur, historique. */
export function SuiviLivraison({ l }: { l: any }) {
  const rang = l.statut === 'ÉCHEC' ? 1 : ETAPES_LIVRAISON.findIndex(([s]) => s === l.statut);
  return (
    <section className="rounded-2xl border border-line p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold">Suivi de la livraison</h2>
        <span className="font-mono text-[13px] text-muted">{l.reference}</span>
      </div>
      <ol className="mb-4 grid grid-cols-3 gap-2" aria-label="Étapes de livraison">
        {ETAPES_LIVRAISON.map(([s, libelle], i) => (
          <li key={s} className="flex flex-col gap-2">
            <span className={cx('h-1.5 rounded-full', i <= rang ? (l.statut === 'ÉCHEC' && i === 1 ? 'bg-alerte' : 'bg-officine') : 'bg-line')} />
            <span className={cx('text-[13.5px]', i <= rang ? 'font-medium text-ink' : 'text-muted')}>{l.statut === 'ÉCHEC' && i === 1 ? 'Échec, nouvelle tentative prévue' : libelle}</span>
          </li>
        ))}
      </ol>
      {l.code_confirmation && (
        <div className="mb-4 rounded-xl bg-officine-soft px-4 py-3">
          <div className="text-[13.5px] text-officine">Code à donner au livreur à la réception du colis</div>
          <div className="font-mono text-[28px] font-semibold tracking-[0.3em] text-officine">{l.code_confirmation}</div>
          <div className="text-[12.5px] text-muted">Ne le communiquez qu’à la remise du colis : il prouve que vous l’avez reçu.</div>
        </div>
      )}
      {l.statut === 'LIVRÉE' && <p className="mb-4 text-[14.5px] text-conforme">Livrée le {dateHeure(l.date_livraison)}, reçue par {l.receptionnaire}.</p>}
      <ul className="flex flex-col gap-2 border-t border-line pt-3 text-[14px]">
        {[...l.evenements].reverse().map((e: any, i: number) => (
          <li key={i} className="flex flex-wrap gap-x-3"><span className="w-32 shrink-0 text-muted">{dateHeure(e.date)}</span><span className="font-medium">{LIBELLES[e.statut] ?? e.statut}</span>{e.commentaire && <span className="text-muted">· {e.commentaire}</span>}</li>
        ))}
      </ul>
    </section>
  );
}

/** Réclamations de la commande, et formulaire pour en ouvrir une. */
export function Reclamations({ commande, onChange }: { commande: any; onChange: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState('PRODUIT_ENDOMMAGÉ');
  const [description, setDescription] = useState('');
  const [qte, setQte] = useState<Record<number, number>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const recues = commande.livraison ? commande.livraison.statut === 'LIVRÉE' : true;
  const possible = !['BROUILLON', 'ANNULÉE'].includes(commande.statut);
  const liste = commande.reclamations ?? [];
  if (!possible && liste.length === 0) return null;
  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault();
    const lignes = Object.entries(qte).filter(([, q]) => q > 0).map(([id_ligne, quantite]) => ({ id_ligne: Number(id_ligne), quantite }));
    if (lignes.length === 0) return setErreur('Indiquez la quantité concernée pour au moins un produit.');
    setEnvoi(true); setErreur(null);
    try {
      await api.post(`/commandes/${commande.id_commande}/reclamations`, { motif, description, lignes });
      setOuvert(false); setDescription(''); setQte({}); onChange();
    } catch (er: any) { setErreur(er.message); } finally { setEnvoi(false); }
  };
  return (
    <section className="rounded-2xl border border-line p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold">Un problème avec votre commande ?</h2>
        {possible && !ouvert && <button className="btn btn-secondaire" onClick={() => setOuvert(true)}>Signaler un problème</button>}
      </div>
      {liste.length > 0 && (
        <ul className="mb-3 flex flex-col gap-2">
          {liste.map((r: any) => {
            const [lib, ton] = STATUTS_RCL[r.statut];
            return (
              <li key={r.id_reclamation} className="rounded-xl bg-paper px-4 py-3 text-[14.5px]">
                <div className="flex flex-wrap items-center gap-2"><span className="font-mono font-semibold">{r.reference}</span><span className={cx('rounded-full px-2.5 py-0.5 text-[12.5px] font-medium', ton)}>{lib}</span><span className="text-muted">{MOTIFS[r.motif]}</span></div>
                {r.reponse && <div className="mt-1">{r.reponse}</div>}
                {r.reference_avoir && <div className="mt-1 text-conforme">Avoir <span className="font-mono">{r.reference_avoir}</span> de {prix(r.montant_avoir)}</div>}
              </li>
            );
          })}
        </ul>
      )}
      {!ouvert && liste.length === 0 && (
        <p className="text-[14px] text-muted">Pour votre sécurité, un médicament n’est repris qu’en cas d’erreur de préparation, de produit endommagé à la livraison ou de rappel de lot. Les produits repris ne sont jamais remis en vente.</p>
      )}
      {ouvert && (
        <form onSubmit={envoyer} className="apparait flex flex-col gap-4">
          <Champ label="Motif">
            <select className="field" value={motif} onChange={(e) => setMotif(e.target.value)}>
              {Object.entries(MOTIFS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Champ>
          {!recues && motif !== 'RAPPEL_LOT' && <p className="rounded-xl bg-vigilance-soft px-4 py-2 text-[14px] text-vigilance">Vous pourrez signaler ce problème une fois le colis reçu.</p>}
          <div>
            <div className="mb-1.5 text-[14px] font-medium">Produits concernés</div>
            <ul className="flex flex-col gap-2">
              {commande.lignes.map((l: any) => (
                <li key={l.id_ligne} className="flex items-center justify-between gap-3 text-[14.5px]">
                  <span>{l.designation} <span className="text-muted">(× {l.quantite})</span></span>
                  <input type="number" min={0} max={l.quantite} className="field w-20 text-right" aria-label={`Quantité concernée : ${l.designation}`}
                    value={qte[l.id_ligne] ?? 0} onChange={(e) => setQte({ ...qte, [l.id_ligne]: Math.max(0, Math.min(l.quantite, Number(e.target.value) || 0)) })} />
                </li>
              ))}
            </ul>
          </div>
          <Champ label="Décrivez le problème"><textarea className="field" rows={3} required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex. : deux boîtes écrasées à l’ouverture du colis" /></Champ>
          {erreur && <Erreur message={erreur} />}
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondaire" onClick={() => setOuvert(false)}>Annuler</button>
            <button className="btn btn-primaire" disabled={envoi}>{envoi ? 'Envoi…' : 'Envoyer la réclamation'}</button>
          </div>
        </form>
      )}
    </section>
  );
}
