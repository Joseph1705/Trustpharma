import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { Button, Champ, Erreur } from '../components/ui';

export function Login() {
  const { connecter } = useAuth();
  const [login, setLogin] = useState('');
  const [mdp, setMdp] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const soumettre = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    try { await connecter(login, mdp); } catch (err: any) { setErreur(err.message); } finally { setEnvoi(false); }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-officine-deep lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 32 32" className="size-9" aria-hidden><rect width="32" height="32" rx="7" fill="#F6D04D" /><path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#123A33" /></svg>
          <span className="text-[20px] font-semibold text-white">TrustPharma</span>
        </div>

        <div className="max-w-lg">
          {/* Étiquette de lot agrandie : le geste quotidien du magasinier */}
          <div className="lot-tag mb-10 inline-block bg-etiquette py-5 pl-9 pr-7 text-etiquette-ink shadow-[0_30px_60px_-20px_rgba(0,0,0,0.5)] [--notch:18px] -rotate-2">
            <div className="text-[13px] font-medium opacity-70">Amoxicilline 1 g · ATB-AMOX-1000-GE</div>
            <div className="mt-1 font-mono text-[40px] font-semibold leading-none tracking-tight">LOT-2511-004</div>
            <div className="mt-3 flex gap-6 text-[13px]">
              <span>Péremption <strong>03/2028</strong></span>
              <span>Emplacement <strong>A-02-01</strong></span>
            </div>
            <svg viewBox="0 0 220 34" className="mt-4 h-9 w-56" aria-hidden>
              {Array.from({ length: 46 }, (_, i) => (
                <rect key={i} x={i * 4.7} y="0" width={[1, 2, 1, 3, 1, 2][(i * 7) % 6]} height="34" fill="currentColor" />
              ))}
            </svg>
          </div>
          <p className="text-[28px] font-semibold leading-tight text-white">Chaque boîte vendue retrouve son lot, son fournisseur et sa date.</p>
          <p className="mt-3 max-w-md text-[15px] text-white/65">Achats, réceptions, stock et ventes d’un grossiste pharmaceutique, tracés lot par lot.</p>
        </div>
        <div className="text-[12px] text-white/40">Version MVP 0.1</div>
      </div>

      <div className="flex items-center justify-center px-6 py-12">
        <form onSubmit={soumettre} className="w-full max-w-sm">
          <h1 className="text-[24px] font-semibold">Connexion</h1>
          <p className="mb-6 mt-1 text-muted">Utilisez l’identifiant fourni par votre administrateur.</p>
          <div className="flex flex-col gap-4">
            <Champ label="Identifiant">
              <input className="field h-10" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} autoFocus required />
            </Champ>
            <Champ label="Mot de passe">
              <input className="field h-10" type="password" autoComplete="current-password" value={mdp} onChange={(e) => setMdp(e.target.value)} required />
            </Champ>
            {erreur && <Erreur message={erreur} />}
            <Button variante="primaire" className="h-10" chargement={envoi} type="submit">Se connecter</Button>
          </div>
          {import.meta.env.VITE_DEMO === 'true' && (
            <div className="mt-8 rounded-md border border-line bg-surface p-3 text-[12.5px] text-muted">
              Démonstration : <span className="font-mono text-ink">admin</span>, <span className="font-mono text-ink">achats</span>,{' '}
              <span className="font-mono text-ink">magasin</span>, <span className="font-mono text-ink">vendeur</span> ou{' '}
              <span className="font-mono text-ink">direction</span>, mot de passe <span className="font-mono text-ink">TrustPharma2026!</span>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
