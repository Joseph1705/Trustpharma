import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import { App } from './App';
import { CompteProvider } from './lib/compte';
import { PanierProvider } from './lib/panier';
import { api } from './lib/api';
import { setDevise } from './lib/format';

api.get('/parametres').then((p) => setDevise(p.devise)).catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename="/boutique">
      <CompteProvider>
        <PanierProvider>
          <App />
        </PanierProvider>
      </CompteProvider>
    </BrowserRouter>
  </StrictMode>,
);
