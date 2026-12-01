import type { ReactNode } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router';
import { LoadingState } from '../components/ui';
import { useAuth } from './AuthProvider';

/** Chemin de retour accepté uniquement s'il reste dans l'application (pas de redirection ouverte). */
export function safeNextPath(raw: string | null): string {
  if (raw === null || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  if (/^\/(connexion|inscription|mot-de-passe-oublie)\b/.test(raw)) return '/';
  return raw;
}

/** Route réservée aux utilisateurs connectés ; sinon renvoi vers la connexion en mémorisant la page demandée. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const location = useLocation();
  if (state.status === 'loading') return <LoadingState label="Ouverture de votre session…" />;
  if (state.status === 'signedOut') {
    const next = `${location.pathname}${location.search}`;
    const query = next === '/' ? '' : `?suite=${encodeURIComponent(next)}`;
    return <Navigate to={`/connexion${query}`} replace />;
  }
  return <>{children}</>;
}

/** Pages de connexion et d'inscription : un utilisateur déjà connecté repart vers sa page. */
export function PublicOnly({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const [params] = useSearchParams();
  if (state.status === 'loading') return <LoadingState label="Ouverture de votre session…" />;
  if (state.status === 'signedIn') return <Navigate to={safeNextPath(params.get('suite'))} replace />;
  return <>{children}</>;
}
