import '@fontsource-variable/inter';
import './styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { createSupabaseServices } from './app/services';
import { checkSupabaseConfig } from './config/supabase-config';
import { createQueryPersister } from './offline/query-cache';

const container = document.getElementById('root');
if (!container) throw new Error('Élément #root introuvable');

const config = checkSupabaseConfig(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);

createRoot(container).render(
  <StrictMode>
    <BrowserRouter>
      {config.ok ? (
        <App services={createSupabaseServices(config.config)} queryPersister={createQueryPersister()} />
      ) : (
        <App services={null} configProblem={config.problem} />
      )}
    </BrowserRouter>
  </StrictMode>,
);

// Application chargeable sans réseau (ADR-0030) : le service worker n'est enregistré qu'en production.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
