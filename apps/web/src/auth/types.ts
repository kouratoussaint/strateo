/** Utilisateur connecté, réduit à ce dont l'interface a besoin (aucun jeton exposé). */
export type AuthUser = { readonly id: string; readonly email: string | null };

/**
 * Erreurs d'authentification traduites en catégories stables. Les codes techniques du fournisseur
 * ne sont jamais affichés (ADR-0017).
 */
export type AuthErrorKind =
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'weak_password'
  | 'same_password'
  | 'invalid_email'
  | 'email_not_authorized'
  | 'rate_limited'
  | 'link_invalid'
  | 'link_other_browser'
  | 'reauthentication'
  | 'signup_disabled'
  | 'network'
  | 'unknown';

export type AuthOutcome = { readonly ok: true } | { readonly ok: false; readonly error: AuthErrorKind };

export type SignUpInput = {
  readonly email: string;
  readonly password: string;
  readonly displayName: string;
  /** Page d'arrivée du lien de confirmation (même origine). */
  readonly redirectTo: string;
};

/** Accès à l'authentification, indépendant du fournisseur (implémentation Supabase et double de test). */
export interface AuthGateway {
  currentUser(): Promise<AuthUser | null>;
  /** Notifie chaque changement de session ; renvoie la fonction de désabonnement. */
  subscribe(listener: (user: AuthUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<AuthOutcome>;
  signUp(input: SignUpInput): Promise<AuthOutcome>;
  resendConfirmation(email: string, redirectTo: string): Promise<AuthOutcome>;
  requestPasswordReset(email: string, redirectTo: string): Promise<AuthOutcome>;
  /** Échange le code reçu par e-mail (PKCE) contre une session. */
  exchangeCode(code: string): Promise<AuthOutcome>;
  updatePassword(password: string): Promise<AuthOutcome>;
  signOut(): Promise<void>;
}
