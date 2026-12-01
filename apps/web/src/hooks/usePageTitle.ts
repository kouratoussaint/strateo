import { useEffect } from 'react';

/** Titre du document, annoncé par les lecteurs d'écran lors d'un changement de page. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · Stratéo`;
  }, [title]);
}
