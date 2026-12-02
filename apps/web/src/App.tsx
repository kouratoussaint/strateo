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
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProfilePage } from './pages/ProfilePage';
import { ConfirmEmailPage } from './pages/auth/ConfirmEmailPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { SignInPage } from './pages/auth/SignInPage';
import { SignUpPage } from './pages/auth/SignUpPage';
import { OutboxSync } from './offline/OutboxSync';
import { PreferencesProvider } from './settings/PreferencesContext';
import type { SoundPlayer } from './settings/sounds';
import { ThemeProvider, useTheme } from './theme/ThemeContext';

// Pages hors du chemin critique, chargées à la demande (paquet initial plus léger).
const ClientsPage = lazy(() => import('./pages/ClientsPage').then((m) => ({ default: m.ClientsPage })));
const DesignSystemPage = lazy(() => import('./pages/DesignSystemPage').then((m) => ({ default: m.DesignSystemPage })));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })));
const WorkspacePage = lazy(() => import('./pages/WorkspacePage').then((m) => ({ default: m.WorkspacePage })));
const NewAuditPage = lazy(() => import('./pages/NewAuditPage').then((m) => ({ default: m.NewAuditPage })));
const AuditPage = lazy(() => import('./pages/AuditPage').then((m) => ({ default: m.AuditPage })));

const page = (node: ReactNode) => <Suspense fallback={<LoadingState label="Chargement de la page…" />}>{node}</Suspense>;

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
    <Route key="ds" path="/design-system" element={page(<DesignSystemRoute />)} />,
    <Route key="conf" path="/confidentialite" element={page(<PrivacyPage />)} />,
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
      <Route path="/bienvenue" element={<RequireAuth>{page(<OnboardingPage />)}</RequireAuth>} />
      <Route element={<RequireAuth><RequireOnboarding><AppShell /></RequireOnboarding></RequireAuth>}>
        <Route index element={<HomePage />} />
        <Route path="profil" element={<ProfilePage />} />
        <Route path="clients" element={page(<ClientsPage />)} />
        <Route path="espaces/:id" element={page(<WorkspacePage />)} />
        <Route path="espaces/:id/audits/nouveau" element={page(<NewAuditPage />)} />
        <Route path="audits/:id" element={page(<AuditPage />)} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export type AppProps = (
  | { readonly services: AppServices; readonly configProblem?: undefined }
  | { readonly services: null; readonly configProblem: ConfigProblem }
) & {
  /** Lecture des sons (remplaçable en test) ; par défaut l'élément audio du navigateur. */
  readonly soundPlayer?: SoundPlayer;
};

/**
 * Racine de l'application, à placer sous un routeur (BrowserRouter en production, MemoryRouter dans les tests).
 * Sans configuration Supabase valide, seules les pages publiques restent accessibles.
 */
export function App(props: AppProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        // Hors connexion, les requêtes sont tentées (données en cache ou erreur avec « Réessayer ») plutôt que suspendues
        // indéfiniment, et les enregistrements décident eux-mêmes de la mise en attente (file d'attente, ADR-0029).
        defaultOptions: { queries: { retry: 1, staleTime: 30_000, networkMode: 'offlineFirst' }, mutations: { retry: 0, networkMode: 'always' } },
      }),
  );
  return (
    <ThemeProvider>
      <PreferencesProvider player={props.soundPlayer}>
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
                  <OutboxSync />
                  <AppRoutes />
                </AuthProvider>
              </QueryClientProvider>
            </ServicesProvider>
          )}
        </LegacyHashRedirect>
      </PreferencesProvider>
    </ThemeProvider>
  );
}
