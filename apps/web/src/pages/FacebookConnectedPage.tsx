import { CircleCheckBig, CircleX } from 'lucide-react';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { Card, EmptyState } from '../components/ui';
import { usePageTitle } from '../hooks/usePageTitle';

/**
 * Retour de la fenêtre de connexion Facebook (ADR-0056). L'onglet de l'audit détecte seul la connexion ; cette page
 * invite seulement à fermer la fenêtre, et la ferme si elle a été ouverte par Stratéo.
 */
export function FacebookConnectedPage() {
  const [params] = useSearchParams();
  const ok = params.get('statut') === 'ok';
  usePageTitle(ok ? 'Connexion Facebook réussie' : 'Connexion Facebook annulée');
  useEffect(() => {
    if (!ok || !window.opener) return undefined;
    const t = setTimeout(() => window.close(), 1500);
    return () => clearTimeout(t);
  }, [ok]);
  return (
    <main id="contenu" tabIndex={-1} className="grid min-h-screen place-items-center p-(--st-screen-margin)">
      <Card className="w-full max-w-md p-2">
        <EmptyState
          titleAs="h1"
          icon={ok ? CircleCheckBig : CircleX}
          title={ok ? 'Connexion Facebook réussie' : 'Connexion Facebook annulée'}
          description={
            ok
              ? 'Vous pouvez fermer cette fenêtre : vos Pages apparaissent dans l’audit en cours.'
              : 'Aucune Page n’a été connectée. Fermez cette fenêtre et réessayez depuis l’audit.'
          }
        />
      </Card>
    </main>
  );
}
