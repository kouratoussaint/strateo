import {
  isAuthApiError,
  isAuthPKCECodeVerifierMissingError,
  isAuthRetryableFetchError,
  isAuthWeakPasswordError,
  type AuthError,
  type SupabaseClient,
  type User,
} from '@supabase/supabase-js';
import type { AuthErrorKind, AuthGateway, AuthOutcome, AuthUser, SignUpInput } from './types';

const toUser = (user: User | null | undefined): AuthUser | null => (user ? { id: user.id, email: user.email ?? null } : null);

/** Traduit une erreur Supabase Auth en catégorie stable (jamais affichée telle quelle). */
export function classifyAuthError(error: unknown): AuthErrorKind {
  if (isAuthRetryableFetchError(error)) return 'network';
  if (isAuthPKCECodeVerifierMissingError(error)) return 'link_other_browser';
  if (isAuthWeakPasswordError(error)) return 'weak_password';
  if (error instanceof TypeError) return 'network';
  if (!isAuthApiError(error) && !(typeof error === 'object' && error !== null && 'code' in error)) return 'unknown';
  const code = (error as AuthError).code;
  switch (code) {
    case 'invalid_credentials':
      return 'invalid_credentials';
    case 'email_not_confirmed':
      return 'email_not_confirmed';
    case 'weak_password':
      return 'weak_password';
    case 'same_password':
      return 'same_password';
    case 'email_address_invalid':
    case 'validation_failed':
      return 'invalid_email';
    case 'email_address_not_authorized':
      return 'email_not_authorized';
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'rate_limited';
    case 'otp_expired':
    case 'flow_state_expired':
    case 'flow_state_not_found':
    case 'bad_code_verifier':
      return 'link_invalid';
    case 'reauthentication_needed':
    case 'reauthentication_not_valid':
    case 'session_not_found':
    case 'session_expired':
      return 'reauthentication';
    case 'signup_disabled':
    case 'email_provider_disabled':
      return 'signup_disabled';
    // Compte existant : réponse identique à une inscription normale (pas d'énumération des comptes).
    case 'user_already_exists':
    case 'email_exists':
      return 'unknown';
    default:
      return 'unknown';
  }
}

const outcome = (error: unknown): AuthOutcome => (error ? { ok: false, error: classifyAuthError(error) } : { ok: true });

/**
 * Compte de la session enregistrée par Supabase Auth sur l'appareil (valeur JSON lue telle quelle), sans la
 * renouveler : seuls l'identifiant et l'adresse sont lus, jamais les jetons. Valeur illisible ou incomplète : aucun.
 */
export function storedSessionUser(raw: string | null): AuthUser | null {
  if (raw === null) return null;
  try {
    const session = JSON.parse(raw) as { refresh_token?: unknown; user?: { id?: unknown; email?: unknown } } | null;
    if (typeof session?.refresh_token !== 'string' || session.refresh_token === '') return null;
    const id = session.user?.id;
    if (typeof id !== 'string' || id === '') return null;
    return { id, email: typeof session.user?.email === 'string' ? session.user.email : null };
  } catch {
    return null;
  }
}

export type AuthGatewayOptions = {
  /** Compte de la session enregistrée sur l'appareil, lu sans réseau (voir storedSessionUser). */
  readonly readStoredUser?: () => AuthUser | null;
};

/** Implémentation Supabase (flux PKCE, échange du code explicite sur les pages de retour). */
export function createSupabaseAuthGateway(client: SupabaseClient, options: AuthGatewayOptions = {}): AuthGateway {
  return {
    async currentUser() {
      const { data, error } = await client.auth.getSession();
      if (data.session) return toUser(data.session.user);
      // Hors connexion, une session dont le jeton d'accès a expiré ne peut pas être renouvelée, mais Supabase la garde
      // (le renouvellement reprend au retour du réseau) : le compte reste ouvert sur l'appareil pour relire les données
      // déjà consultées et mettre des audits en attente (ADR-0031). Toute autre erreur : déconnecté.
      if (error && isAuthRetryableFetchError(error)) return options.readStoredUser?.() ?? null;
      return null;
    },
    subscribe(listener) {
      const { data } = client.auth.onAuthStateChange((event, session) => {
        // L'état initial vient de currentUser() : l'événement initial, vide quand le renouvellement échoue faute de
        // réseau, ne doit pas fermer une session encore valable.
        if (event === 'INITIAL_SESSION') return;
        listener(toUser(session?.user));
      });
      return () => data.subscription.unsubscribe();
    },
    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      return outcome(error);
    },
    async signUp({ email, password, displayName, redirectTo }: SignUpInput) {
      const { error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: redirectTo, data: { display_name: displayName.trim() } },
      });
      if (error && (error.code === 'user_already_exists' || error.code === 'email_exists')) return { ok: true };
      return outcome(error);
    },
    async resendConfirmation(email, redirectTo) {
      const { error } = await client.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: redirectTo } });
      return outcome(error);
    },
    async requestPasswordReset(email, redirectTo) {
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo });
      // Adresse inconnue : même réponse qu'une adresse connue.
      if (error && (error.code === 'user_not_found')) return { ok: true };
      return outcome(error);
    },
    async exchangeCode(code) {
      const { error } = await client.auth.exchangeCodeForSession(code);
      return outcome(error);
    },
    async updatePassword(password) {
      const { error } = await client.auth.updateUser({ password });
      return outcome(error);
    },
    async signOut() {
      // Déconnexion locale même si le réseau est indisponible : la session ne doit pas survivre.
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    },
  };
}
