import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// Machines d'intégration continue parfois chargées : délai d'attente des recherches asynchrones porté à 3 s.
configure({ asyncUtilTimeout: 3000 });

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-theme');
  localStorage.clear();
});
