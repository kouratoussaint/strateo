import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { ErrorState, LoadingState } from '../components/ui';
import { dataErrorMessage } from '../data/messages';
import { useProfile } from '../data/useProfile';

/** L'application n'est accessible qu'une fois le mode choisi et le premier espace créé (page /bienvenue). */
export function RequireOnboarding({ children }: { children: ReactNode }) {
  const profile = useProfile();
  if (profile.isPending) return <LoadingState label="Ouverture de votre compte…" />;
  if (profile.isLoadingError) {
    return (
      <main id="contenu" tabIndex={-1} className="p-(--st-screen-margin)">
        <ErrorState titleAs="h1" title="Compte indisponible" description={dataErrorMessage(profile.error)} onRetry={() => void profile.refetch()} />
      </main>
    );
  }
  if (profile.data.accountMode === null) return <Navigate to="/bienvenue" replace />;
  return <>{children}</>;
}
