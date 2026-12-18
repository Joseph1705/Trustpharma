import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Produits, ProduitDetail } from './pages/Produits';
import { Fournisseurs, FournisseurDetail } from './pages/Fournisseurs';
import { Clients, ClientDetail } from './pages/Clients';
import { Achats, AchatForm, AchatDetail } from './pages/Achats';
import { Receptions, ReceptionForm, ReceptionDetail } from './pages/Receptions';
import { Lots, LotDetail, Mouvements } from './pages/Stock';
import { Ventes, VenteForm, VenteDetail, Paiements } from './pages/Ventes';
import { Utilisateurs, Parametres } from './pages/Admin';
import { Livraisons, MesLivraisons, Reclamations, ReclamationDetail } from './pages/Livraisons';
import { Analyse } from './pages/Analyse';

export function App() {
  const { user, chargement, livreurSeul } = useAuth();
  if (chargement) return <div className="grid min-h-screen place-items-center text-muted">Chargement…</div>;
  if (!user) return <Login />;
  // Le livreur n'a accès qu'à ses livraisons : aucune autre page n'est montée.
  if (livreurSeul) return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="livraisons" element={<MesLivraisons />} />
        <Route path="*" element={<Navigate to="/livraisons" replace />} />
      </Route>
    </Routes>
  );
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="produits" element={<Produits />} />
        <Route path="produits/:id" element={<ProduitDetail />} />
        <Route path="fournisseurs" element={<Fournisseurs />} />
        <Route path="fournisseurs/:id" element={<FournisseurDetail />} />
        <Route path="clients" element={<Clients />} />
        <Route path="clients/:id" element={<ClientDetail />} />
        <Route path="achats" element={<Achats />} />
        <Route path="achats/nouveau" element={<AchatForm />} />
        <Route path="achats/:id/modifier" element={<AchatForm />} />
        <Route path="achats/:id" element={<AchatDetail />} />
        <Route path="receptions" element={<Receptions />} />
        <Route path="receptions/nouvelle" element={<ReceptionForm />} />
        <Route path="receptions/:id" element={<ReceptionDetail />} />
        <Route path="lots" element={<Lots />} />
        <Route path="lots/:id" element={<LotDetail />} />
        <Route path="mouvements" element={<Mouvements />} />
        <Route path="ventes" element={<Ventes />} />
        <Route path="ventes/nouvelle" element={<VenteForm />} />
        <Route path="ventes/:id/modifier" element={<VenteForm />} />
        <Route path="ventes/:id" element={<VenteDetail />} />
        <Route path="paiements" element={<Paiements />} />
        <Route path="livraisons" element={<Livraisons />} />
        <Route path="reclamations" element={<Reclamations />} />
        <Route path="reclamations/:id" element={<ReclamationDetail />} />
        <Route path="analyse" element={<Analyse />} />
        <Route path="admin/utilisateurs" element={<Utilisateurs />} />
        <Route path="admin/parametres" element={<Parametres />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
