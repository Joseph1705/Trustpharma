import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompte } from '../lib/compte';
import { cx } from '../lib/format';
import { Champ, Erreur } from '../components/ui';

export function Connexion() {
  const { compte, setCompte } = useCompte();
  const [params] = useSearchParams();
  const suite = params.get('suite')?.startsWith('/') ? params.get('suite')! : '/compte';
  const [onglet, setOnglet] = useState<'connexion' | 'inscription'>('connexion');
  const [type, setType] = useState<'B2C' | 'B2B'>('B2C');
  const [f, setF] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const nav = useNavigate();
  if (compte) return <Navigate to={suite} replace />;
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnvoi(true); setErreur(null);
    try {
      const c = onglet === 'connexion'
        ? await api.post('/compte/connexion', { email: f.email, mot_de_passe: f.mot_de_passe })
        : await api.post('/compte/inscription', {
          type_client: type, email: f.email, mot_de_passe: f.mot_de_passe, telephone: f.telephone, adresse: f.adresse || null,
          ...(type === 'B2C' ? { nom: f.nom, prenom: f.prenom || null } : { raison_sociale: f.raison_sociale, numero_agrement: f.numero_agrement || null, nom: f.nom || null }),
        });
      setCompte(c);
      nav(suite, { replace: true });
    } catch (e: any) { setErreur(e.message); } finally { setEnvoi(false); }
  };

  return (
    <div className="mx-auto max-w-[520px]">
      <div className="mb-6 grid grid-cols-2 rounded-full bg-paper p-1" role="tablist">
        {(['connexion', 'inscription'] as const).map((o) => (
          <button key={o} role="tab" aria-selected={onglet === o} onClick={() => { setOnglet(o); setErreur(null); }}
            className={cx('h-11 rounded-full text-[15px] font-semibold', onglet === o ? 'bg-white shadow-sm' : 'text-muted')}>
            {o === 'connexion' ? 'Se connecter' : 'Créer un compte'}
          </button>
        ))}
      </div>
      <form onSubmit={envoyer} className="flex flex-col gap-4 rounded-2xl border border-line p-6">
        {onglet === 'inscription' && (
          <div className="grid grid-cols-2 gap-2">
            {(['B2C', 'B2B'] as const).map((t) => (
              <label key={t} className={cx('flex cursor-pointer flex-col rounded-xl border p-3', type === t ? 'border-officine bg-officine-soft/60' : 'border-line')}>
                <span className="flex items-center gap-2 font-medium"><input type="radio" className="size-4 accent-[#0f5c4c]" checked={type === t} onChange={() => setType(t)} />{t === 'B2C' ? 'Particulier' : 'Professionnel'}</span>
                <span className="text-[13px] text-muted">{t === 'B2C' ? 'Pour vous et votre famille' : 'Officine, clinique, centre de santé'}</span>
              </label>
            ))}
          </div>
        )}
        {onglet === 'inscription' && type === 'B2C' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Champ label="Nom"><input className="field" required autoComplete="family-name" value={f.nom ?? ''} onChange={set('nom')} /></Champ>
            <Champ label="Prénom"><input className="field" autoComplete="given-name" value={f.prenom ?? ''} onChange={set('prenom')} /></Champ>
          </div>
        )}
        {onglet === 'inscription' && type === 'B2B' && <>
          <Champ label="Raison sociale"><input className="field" required autoComplete="organization" value={f.raison_sociale ?? ''} onChange={set('raison_sociale')} /></Champ>
          <Champ label="N° d’agrément (facultatif)" aide="Nécessaire pour les produits réservés aux professionnels ; il sera vérifié par notre équipe.">
            <input className="field" value={f.numero_agrement ?? ''} onChange={set('numero_agrement')} />
          </Champ>
          <Champ label="Nom du contact (facultatif)"><input className="field" value={f.nom ?? ''} onChange={set('nom')} /></Champ>
        </>}
        <Champ label="E-mail"><input className="field" type="email" required autoComplete="email" value={f.email ?? ''} onChange={set('email')} /></Champ>
        <Champ label="Mot de passe" aide={onglet === 'inscription' ? '8 caractères minimum' : undefined}>
          <input className="field" type="password" required minLength={onglet === 'inscription' ? 8 : 1} autoComplete={onglet === 'inscription' ? 'new-password' : 'current-password'} value={f.mot_de_passe ?? ''} onChange={set('mot_de_passe')} />
        </Champ>
        {onglet === 'inscription' && <>
          <Champ label="Téléphone"><input className="field" type="tel" required autoComplete="tel" value={f.telephone ?? ''} onChange={set('telephone')} /></Champ>
          <Champ label="Adresse (facultatif)" aide="Proposée par défaut pour la livraison"><textarea className="field" value={f.adresse ?? ''} onChange={set('adresse')} /></Champ>
        </>}
        {erreur && <Erreur message={erreur} />}
        <button className="btn btn-primaire" disabled={envoi}>{envoi ? 'Patientez…' : onglet === 'connexion' ? 'Se connecter' : 'Créer mon compte'}</button>
      </form>
    </div>
  );
}
