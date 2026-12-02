import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { AppShell } from './app/AppShell';
import { ServicesProvider, type AppServices } from './app/services';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { PublicOnly, RequireAuth } from './auth/guards';
import { RequireOnboarding } from './auth/RequireOnboarding';
import { LoadingState } from './components/ui';
import type { ConfigProblem } from './config/supabase-config';
import { ConfigMissingPage } from './pages/ConfigMissingPage';
import { DesignSystemPage } from './pages/DesignSystemPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ProfilePage } from './pages/ProfilePage';
import { ConfirmEmailPage } from './pages/auth/ConfirmEmailPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { SignInPage } from './pages/auth/SignInPage';
import { SignUpPage } from './pages/auth/SignUpPage';
import { ThemeProvider, useTheme } from './theme/ThemeContext';

// Chargé à la demande et seulement si le laboratoire est inclus dans ce build (ADR-0015). La condition est écrite
// ici en toutes lettres (et non importée) : Vite la remplace par une constante et le chunk n'est alors pas produit.
const LaboratoirePage =
  import.meta.env.DEV || import.meta.env.VITE_LABORATOIRE === '1'
    ? lazy(() => import('./pages/laboratoire/LaboratoirePage').then((m) => ({ default: m.LaboratoirePage })))
    : null;

function SkipLink() {
  return (
    <a
      href="#contenu"
      onClick={(event) => {
        // Ne pas modifier l'adresse : déplacer seulement le focus vers le contenu.
        event.preventDefault();
        document.getElementById('contenu')?.focus();
      }}
      className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-20 focus:rounded-button focus:bg-surface focus:p-3"
    >
      Aller au contenu
    </a>
  );
}

/** Anciennes adresses « #/page » (navigation par ancre des premières versions) → « /page ». */
function LegacyHashRedirect({ children }: { children: ReactNode }) {
  const { hash } = useLocation();
  if (hash.startsWith('#/')) return <Navigate to={hash.slice(1)} replace />;
  return <>{children}</>;
}

/** Les données mises en cache d'un utilisateur ne doivent jamais être visibles par le suivant. */
function ClearCacheOnSignOut() {
  const { state } = useAuth();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (state.status === 'signedOut') queryClient.clear();
  }, [state.status, queryClient]);
  return null;
}

function DesignSystemRoute() {
  const { theme, setTheme } = useTheme();
  return <DesignSystemPage theme={theme} onThemeChange={setTheme} />;
}

/** Pages accessibles sans serveur ni compte. */
function publicRoutes() {
  return [
    <Route key="ds" path="/design-system" element={<DesignSystemRoute />} />,
    <Route key="conf" path="/confidentialite" element={<PrivacyPage />} />,
    LaboratoirePage !== null ? (
      <Route
        key="labo"
        path="/laboratoire"
        element={
          <Suspense fallback={<LoadingState label="Chargement du laboratoire…" />}>
            <LaboratoirePage />
          </Suspense>
        }
      />
    ) : null,
  ];
}

function AppRoutes() {
  return (
    <Routes>
      {publicRoutes()}
      <Route path="/connexion" element={<PublicOnly><SignInPage /></PublicOnly>} />
      <Route path="/inscription" element={<PublicOnly><SignUpPage /></PublicOnly>} />
      <Route path="/mot-de-passe-oublie" element={<PublicOnly><ForgotPasswordPage /></PublicOnly>} />
      <Route path="/auth/confirmation" element={<ConfirmEmailPage />} />
      <Route path="/reinitialiser" element={<ResetPasswordPage />} />
      <Route path="/bienvenue" element={<RequireAuth><OnboardingPage /></RequireAuth>} />
      <Route element={<RequireAuth><RequireOnboarding><AppShell /></RequireOnboarding></RequireAuth>}>
        <Route index element={<HomePage />} />
        <Route path="profil" element={<ProfilePage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export type AppProps =
  | { readonly services: AppServices; readonly configProblem?: undefined }
  | { readonly services: null; readonly configProblem: ConfigProblem };

/**
 * Racine de l'application, à placer sous un routeur (BrowserRouter en production, MemoryRouter dans les tests).
 * Sans configuration Supabase valide, seules les pages publiques restent accessibles.
 */
export function App(props: AppProps) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000 }, mutations: { retry: 0 } } }),
  );
  return (
    <ThemeProvider>
      <SkipLink />
      <LegacyHashRedirect>
        {props.services === null ? (
          <Routes>
            {publicRoutes()}
            <Route path="*" element={<ConfigMissingPage problem={props.configProblem} />} />
          </Routes>
        ) : (
          <ServicesProvider services={props.services}>
            <QueryClientProvider client={queryClient}>
              <AuthProvider gateway={props.services.auth}>
                <ClearCacheOnSignOut />
                <AppRoutes />
              </AuthProvider>
            </QueryClientProvider>
          </ServicesProvider>
        )}
      </LegacyHashRedirect>
    </ThemeProvider>
  );
}
