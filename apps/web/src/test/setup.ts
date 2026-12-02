import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// Machines d'intégration continue parfois chargées : délai d'attente des recherches asynchrones porté à 10 s.
configure({ asyncUtilTimeout: 10000 });

afterEach(() => {
  // Les tests du rendu PDF s'exécutent dans l'environnement Node (sans DOM).
  if (typeof document === 'undefined') return;
  cleanup();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-motion');
  localStorage.clear();
});
