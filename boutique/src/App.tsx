import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Catalogue } from './pages/Catalogue';
import { Produit } from './pages/Produit';
import { Panier } from './pages/Panier';
import { Commander } from './pages/Commander';
import { Connexion } from './pages/Connexion';
import { Compte, Commande } from './pages/Compte';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Catalogue />} />
        <Route path="produits/:id" element={<Produit />} />
        <Route path="panier" element={<Panier />} />
        <Route path="commander" element={<Commander />} />
        <Route path="connexion" element={<Connexion />} />
        <Route path="compte" element={<Compte />} />
        <Route path="compte/commandes/:id" element={<Commande />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
