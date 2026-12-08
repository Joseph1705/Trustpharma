import { createContext, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { date } from '../lib/format';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };

// ---------------------------------------------------------------- Boutons

type Variante = 'primaire' | 'secondaire' | 'discret' | 'danger';
const VARIANTES: Record<Variante, string> = {
  primaire: 'bg-officine text-white hover:bg-officine-hover border-transparent',
  secondaire: 'bg-surface text-ink border-line-strong hover:bg-sunken',
  discret: 'bg-transparent text-officine border-transparent hover:bg-officine-soft',
  danger: 'bg-surface text-alerte border-alerte/40 hover:bg-alerte-soft',
};

export function Button({ variante = 'secondaire', petit, className, chargement, children, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; petit?: boolean; chargement?: boolean }) {
  return (
    <button
      {...p}
      disabled={p.disabled || chargement}
      className={cx(
        'appui inline-flex items-center justify-center gap-1.5 rounded-md border font-medium disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
        petit ? 'h-8 px-2.5 text-[13px]' : 'h-9 px-3.5',
        VARIANTES[variante], className,
      )}
    >
      {chargement && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- Statuts

type Ton = 'neutre' | 'conforme' | 'vigilance' | 'alerte' | 'info' | 'officine';
const TONS: Record<Ton, string> = {
  neutre: 'bg-sunken text-muted',
  conforme: 'bg-conforme-soft text-conforme',
  vigilance: 'bg-vigilance-soft text-vigilance',
  alerte: 'bg-alerte-soft text-alerte',
  info: 'bg-info-soft text-info',
  officine: 'bg-officine-soft text-officine',
};

const STATUTS: Record<string, [string, Ton]> = {
  BROUILLON: ['Brouillon', 'neutre'],
  VALIDÉ: ['Validé', 'info'],
  VALIDÉE: ['Validée', 'info'],
  PARTIELLEMENT_REÇU: ['Reçu en partie', 'vigilance'],
  REÇU: ['Reçu', 'conforme'],
  ANNULÉ: ['Annulé', 'neutre'],
  ANNULÉE: ['Annulée', 'neutre'],
  PAYÉE: ['Payée', 'conforme'],
  PARTIELLEMENT_PAYÉE: ['Payée en partie', 'vigilance'],
  ÉMISE: ['Émise', 'info'],
  DISPONIBLE: ['Disponible', 'conforme'],
  QUARANTAINE: ['Quarantaine', 'vigilance'],
  BLOQUÉ: ['Bloqué', 'alerte'],
  RAPPELÉ: ['Rappelé', 'alerte'],
  PÉRIMÉ: ['Périmé', 'alerte'],
  ÉPUISÉ: ['Épuisé', 'neutre'],
  ENTRÉE: ['Entrée', 'conforme'],
  SORTIE: ['Sortie', 'info'],
  AJUSTEMENT: ['Ajustement', 'vigilance'],
  RETOUR: ['Retour', 'officine'],
  DESTRUCTION: ['Destruction', 'alerte'],
  TRANSFERT: ['Transfert', 'neutre'],
  EN_PRÉPARATION: ['En préparation', 'neutre'],
  EXPÉDIÉE: ['Expédiée', 'info'],
  LIVRÉE: ['Livrée', 'conforme'],
  ÉCHEC: ['Échec de livraison', 'alerte'],
  OUVERTE: ['Ouverte', 'vigilance'],
  ACCEPTÉE: ['Acceptée', 'conforme'],
  REFUSÉE: ['Refusée', 'neutre'],
};

export function Statut({ valeur, ton }: { valeur: string; ton?: Ton }) {
  const [libelle, t] = STATUTS[valeur] ?? [valeur, 'neutre'];
  return (
    <span className={cx('inline-flex h-[22px] items-center rounded-full px-2 text-[12px] font-medium whitespace-nowrap', TONS[ton ?? t])}>
      {libelle}
    </span>
  );
}

export function Pastille({ ton = 'neutre', children }: { ton?: Ton; children: ReactNode }) {
  return <span className={cx('inline-flex h-[22px] items-center rounded-full px-2 text-[12px] font-medium whitespace-nowrap', TONS[ton])}>{children}</span>;
}

export const libelleStatut = (v: string) => STATUTS[v]?.[0] ?? v;

// ---------------------------------------------------------------- Codes et étiquette de lot

/** Code métier : police à chasse fixe, car ce sont des codes scannés et dictés au téléphone. */
export function Code({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('whitespace-nowrap font-mono text-[12.5px] tracking-tight text-ink', className)}>{children}</span>;
}

/** Étiquette de lot : le code sur fond jaune + une jauge de péremption. */
export function LotTag({ numero, peremption, jours, compact }: { numero: string; peremption?: string; jours?: number | null; compact?: boolean }) {
  const ton = jours == null ? null : jours <= 0 ? 'alerte' : jours <= 90 ? 'vigilance' : 'conforme';
  // Jauge : 0 à 24 mois, pleine = loin de la péremption.
  const remplissage = jours == null ? 0 : Math.max(4, Math.min(100, (jours / 730) * 100));
  return (
    <span className="inline-flex items-center gap-2 align-middle">
      <span className="lot-tag inline-flex h-[22px] items-center bg-etiquette pl-2.5 pr-2 font-mono text-[12px] font-semibold text-etiquette-ink">
        {numero}
      </span>
      {!compact && peremption && (
        <span className="inline-flex items-center gap-1.5 text-[12px] text-muted" title={`Péremption ${date(peremption)}`}>
          <span className="relative h-1.5 w-10 overflow-hidden rounded-full bg-sunken" aria-hidden>
            <span
              className={cx('absolute inset-y-0 left-0 rounded-full', ton === 'alerte' ? 'bg-alerte' : ton === 'vigilance' ? 'bg-vigilance' : 'bg-conforme')}
              style={{ width: `${remplissage}%` }}
            />
          </span>
          <span className={cx(ton === 'alerte' && 'text-alerte font-medium', ton === 'vigilance' && 'text-vigilance font-medium')}>
            {date(peremption)}
          </span>
        </span>
      )}
    </span>
  );
}

// ---------------------------------------------------------------- Mise en page

export function PageHeader({ titre, sousTitre, actions, retour }: { titre: ReactNode; sousTitre?: ReactNode; actions?: ReactNode; retour?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {retour && <div className="mb-1 text-[13px]">{retour}</div>}
        <h1 className="text-[22px] font-semibold leading-tight text-ink">{titre}</h1>
        {sousTitre && <div className="mt-1 text-muted">{sousTitre}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ titre, actions, children, className, flush }: { titre?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx('rounded-lg border border-line bg-surface', className)}>
      {(titre || actions) && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <h2 className="text-[14px] font-semibold text-ink">{titre}</h2>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? '' : 'p-4'}>{children}</div>
    </section>
  );
}

export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto">{children}</div>;
}

export function Vide({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center text-muted">
      <p className="max-w-sm">{children}</p>
      {action}
    </div>
  );
}

export function Chargement() {
  return <div className="px-4 py-10 text-center text-muted">Chargement…</div>;
}

export function Erreur({ message }: { message: string }) {
  return <div className="rounded-md border border-alerte/30 bg-alerte-soft px-3 py-2 text-alerte">{message}</div>;
}

export function Definition({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(110px,auto)_1fr] gap-x-4 gap-y-2">
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0 break-words">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

// ---------------------------------------------------------------- Formulaires

export function Champ({ label, aide, erreur, children, className }: { label: string; aide?: ReactNode; erreur?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('flex flex-col gap-1', className)}>
      <span className="text-[13px] font-medium text-ink">{label}</span>
      {children}
      {aide && !erreur && <span className="text-[12px] text-muted">{aide}</span>}
      {erreur && <span className="text-[12px] text-alerte">{erreur}</span>}
    </label>
  );
}

export function Recherche({ valeur, onChange, placeholder }: { valeur: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative w-full sm:w-72">
      <svg className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <circle cx="9" cy="9" r="5.5" /><path d="m13.5 13.5 3.5 3.5" strokeLinecap="round" />
      </svg>
      <input className="field pl-8" type="search" value={valeur} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

export function Filtres<T extends string>({ options, valeur, onChange }: { options: [T, string][]; valeur: T; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex flex-wrap rounded-md border border-line-strong bg-surface p-0.5" role="tablist">
      {options.map(([v, l]) => (
        <button key={v} role="tab" aria-selected={valeur === v} onClick={() => onChange(v)}
          className={cx('appui h-7 rounded px-2.5 text-[13px] font-medium', valeur === v ? 'bg-officine text-white' : 'text-muted hover:text-ink')}>
          {l}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Fenêtres

export function Modal({ titre, ouvert, onClose, children, large, pied }: { titre: string; ouvert: boolean; onClose: () => void; children: ReactNode; large?: boolean; pied?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Le contenu reste affiché pendant l'animation de sortie, pour que la fenêtre reparte entière.
  const [rendu, setRendu] = useState(ouvert);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (ouvert) {
      setRendu(true);
      if (!d.open) d.showModal();
      return;
    }
    if (d.open) d.close();
    const t = setTimeout(() => setRendu(false), 260);
    return () => clearTimeout(t);
  }, [ouvert]);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={onClose}
      className={cx('fenetre m-auto w-[calc(100%-32px)] rounded-xl border border-line bg-surface p-0 text-ink shadow-[0_24px_64px_-12px_rgba(18,58,51,0.35)]', large ? 'max-w-3xl' : 'max-w-lg')}>
      {(ouvert || rendu) && (
        <div className="flex max-h-[88vh] flex-col">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="text-[16px] font-semibold">{titre}</h2>
            <button onClick={onClose} className="appui rounded-md p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Fermer">
              <svg viewBox="0 0 20 20" className="size-4" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m5 5 10 10M15 5 5 15" /></svg>
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {pied && <div className="flex justify-end gap-2 border-t border-line bg-paper/60 px-5 py-3">{pied}</div>}
        </div>
      )}
    </dialog>
  );
}

/** Demande un motif avant une action tracée (annulation, changement de statut…). */
export function DemandeMotif({ ouvert, titre, description, action, variante = 'primaire', onClose, onConfirm, enfants }: {
  ouvert: boolean; titre: string; description?: ReactNode; action: string; variante?: Variante;
  onClose: () => void; onConfirm: (motif: string) => Promise<void>; enfants?: ReactNode;
}) {
  const [motif, setMotif] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { if (ouvert) { setMotif(''); setErreur(null); } }, [ouvert]);
  const valider = async () => {
    if (!motif.trim()) return setErreur('Indiquez un motif : il est conservé dans la traçabilité.');
    setEnvoi(true);
    try { await onConfirm(motif.trim()); onClose(); } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };
  return (
    <Modal titre={titre} ouvert={ouvert} onClose={onClose}
      pied={<><Button onClick={onClose}>Retour</Button><Button variante={variante} chargement={envoi} onClick={valider}>{action}</Button></>}>
      <div className="flex flex-col gap-3">
        {description && <div className="text-muted">{description}</div>}
        {enfants}
        <Champ label="Motif">
          <textarea className="field" rows={3} value={motif} onChange={(e) => setMotif(e.target.value)} autoFocus />
        </Champ>
        {erreur && <Erreur message={erreur} />}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Notifications

type TonToast = 'ok' | 'erreur' | 'nouveau';
interface Toast { id: number; texte: ReactNode; ton: TonToast; lien?: string; sortie?: boolean }
/** notifier(texte, ton, lien) : avec un lien, cliquer sur la notification y mène. */
const ToastCtx = createContext<(texte: ReactNode, ton?: TonToast, lien?: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const naviguer = useNavigate();
  // Sortie en deux temps : on joue l'animation de départ, puis on retire la notification.
  const fermer = (id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, sortie: true } : x)));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 250);
  };
  const notifier = (texte: ReactNode, ton: TonToast = 'ok', lien?: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, texte, ton, lien }]);
    setTimeout(() => fermer(id), ton === 'nouveau' ? 12000 : ton === 'erreur' ? 7000 : 3500);
  };
  return (
    <ToastCtx.Provider value={notifier}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2" role="status" aria-live="polite">
        {toasts.map((t) => (
          <button key={t.id} type="button" onClick={() => { fermer(t.id); if (t.lien) naviguer(t.lien); }} title={t.lien ? 'Ouvrir' : 'Fermer'} data-sortie={t.sortie || undefined}
            className={cx('toast toast-in appui rounded-lg px-4 py-2.5 text-left text-[13.5px] font-medium shadow-[0_12px_32px_-12px_rgba(0,0,0,.45)]',
              t.ton === 'ok' ? 'bg-officine-deep text-white' : t.ton === 'nouveau' ? 'bg-etiquette text-etiquette-ink' : 'bg-alerte text-white')}>
            {t.texte}
          </button>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
