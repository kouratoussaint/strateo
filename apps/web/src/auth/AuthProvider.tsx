import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthGateway, AuthUser } from './types';

export type AuthState =
  | { readonly status: 'loading' }
  | { readonly status: 'signedOut' }
  | { readonly status: 'signedIn'; readonly user: AuthUser };

type AuthContextValue = { readonly state: AuthState; readonly gateway: AuthGateway };

const AuthContext = createContext<AuthContextValue | null>(null);

/** Source unique de l'état de session : session restaurée au démarrage puis suivie en continu. */
export function AuthProvider({ gateway, children }: { gateway: AuthGateway; children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    const apply = (user: AuthUser | null) => {
      if (active) setState(user ? { status: 'signedIn', user } : { status: 'signedOut' });
    };
    const unsubscribe = gateway.subscribe(apply);
    gateway.currentUser().then(apply, () => apply(null));
    return () => {
      active = false;
      unsubscribe();
    };
  }, [gateway]);

  const value = useMemo(() => ({ state, gateway }), [state, gateway]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === null) throw new Error('useAuth doit être utilisé sous AuthProvider');
  return value;
}

/** Utilisateur connecté (à utiliser uniquement sous une route protégée). */
export function useCurrentUser(): AuthUser {
  const { state } = useAuth();
  if (state.status !== 'signedIn') throw new Error('Aucun utilisateur connecté');
  return state.user;
}
