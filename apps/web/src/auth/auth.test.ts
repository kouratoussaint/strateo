import {
  AuthApiError,
  AuthPKCECodeVerifierMissingError,
  AuthRetryableFetchError,
  AuthWeakPasswordError,
  type SupabaseClient,
} from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { FakeAuth } from '../test/fakes';
import { exchangeOnce, linkErrorFrom } from './exchange';
import { safeNextPath } from './guards';
import { AUTH_ERROR_MESSAGES } from './messages';
import { isPasswordAcceptable, isPlausibleEmail, passwordRules } from './password';
import { classifyAuthError, createSupabaseAuthGateway, storedSessionUser } from './supabase-gateway';

describe('politique de mot de passe (identique à supabase/config.jsonc)', () => {
  it.each([
    ['Abcdefghi1', true],
    ['abcdefghi1', false],
    ['ABCDEFGHI1', false],
    ['Abcdefghij', false],
    ['Abcdefgh1', false],
    // Comme le serveur, seules les lettres ASCII comptent pour les règles minuscule/majuscule.
    ['Éléphant-12', false],
    ['Éléphant-B12', true],
    [`A1${'b'.repeat(70)}`, true],
    [`A1${'b'.repeat(71)}`, false],
    [`Ab1${'é'.repeat(35)}`, false],
  ])('%s → %s', (password, ok) => {
    expect(isPasswordAcceptable(password)).toBe(ok);
  });

  it('détaille chaque règle', () => {
    expect(passwordRules('abc').map((r) => [r.id, r.ok])).toEqual([
      ['length', false],
      ['lower', true],
      ['upper', false],
      ['digit', false],
      ['max', true],
    ]);
  });

  it('vérifie grossièrement le format de l’adresse e-mail', () => {
    expect(isPlausibleEmail(' nom@domaine.bf ')).toBe(true);
    for (const bad of ['', 'nom', 'nom@', '@domaine.bf', 'nom@domaine', 'n om@domaine.bf', `${'a'.repeat(250)}@d.bf`]) {
      expect(isPlausibleEmail(bad)).toBe(false);
    }
  });
});

describe('retour après connexion (pas de redirection ouverte)', () => {
  it.each([
    [null, '/'],
    ['/profil', '/profil'],
    ['/profil?onglet=1', '/profil?onglet=1'],
    ['//exemple.com', '/'],
    ['/\\exemple.com', '/'],
    ['https://exemple.com', '/'],
    ['profil', '/'],
    ['/connexion', '/'],
    ['/inscription?suite=/x', '/'],
  ])('%s → %s', (raw, expected) => {
    expect(safeNextPath(raw)).toBe(expected);
  });
});

describe('traduction des erreurs Supabase Auth', () => {
  it.each([
    [new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'), 'invalid_credentials'],
    [new AuthApiError('Email not confirmed', 400, 'email_not_confirmed'), 'email_not_confirmed'],
    [new AuthApiError('x', 422, 'same_password'), 'same_password'],
    [new AuthApiError('x', 400, 'email_address_invalid'), 'invalid_email'],
    [new AuthApiError('x', 400, 'email_address_not_authorized'), 'email_not_authorized'],
    [new AuthApiError('x', 429, 'over_email_send_rate_limit'), 'rate_limited'],
    [new AuthApiError('x', 429, 'over_request_rate_limit'), 'rate_limited'],
    [new AuthApiError('x', 403, 'otp_expired'), 'link_invalid'],
    [new AuthApiError('x', 404, 'flow_state_not_found'), 'link_invalid'],
    [new AuthApiError('x', 401, 'reauthentication_needed'), 'reauthentication'],
    [new AuthApiError('x', 422, 'signup_disabled'), 'signup_disabled'],
    [new AuthApiError('x', 422, 'user_already_exists'), 'unknown'],
    [new AuthApiError('x', 500, 'unexpected_failure'), 'unknown'],
    [new AuthWeakPasswordError('faible', 422, ['pwned']), 'weak_password'],
    [new AuthRetryableFetchError('réseau', 0), 'network'],
    [new AuthPKCECodeVerifierMissingError(), 'link_other_browser'],
    [new TypeError('Failed to fetch'), 'network'],
    ['texte', 'unknown'],
  ])('%s → %s', (error, kind) => {
    expect(classifyAuthError(error)).toBe(kind);
  });

  it('a un message français pour chaque catégorie, sans code technique', () => {
    for (const message of Object.values(AUTH_ERROR_MESSAGES)) {
      expect(message.length).toBeGreaterThan(10);
      expect(message).not.toMatch(/[a-z]+_[a-z]+|\b\d{3}\b|error/i);
    }
  });
});

/** Client Supabase minimal : seules les méthodes d'authentification utilisées sont simulées. */
function stubClient(overrides: Record<string, unknown> = {}) {
  const auth = {
    getSession: vi.fn(async () => ({ data: { session: { user: { id: 'u1', email: 'a@b.bf' } } }, error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    signInWithPassword: vi.fn(async () => ({ data: {}, error: null })),
    signUp: vi.fn(async () => ({ data: {}, error: null })),
    resend: vi.fn(async () => ({ data: {}, error: null })),
    resetPasswordForEmail: vi.fn(async () => ({ data: {}, error: null })),
    exchangeCodeForSession: vi.fn(async () => ({ data: {}, error: null })),
    updateUser: vi.fn(async () => ({ data: {}, error: null })),
    signOut: vi.fn(async () => ({ error: null })),
    ...overrides,
  };
  return { client: { auth } as unknown as SupabaseClient, auth };
}

describe('passerelle Supabase Auth', () => {
  it('restaure la session sans exposer de jeton', async () => {
    const { client } = stubClient();
    expect(await createSupabaseAuthGateway(client).currentUser()).toEqual({ id: 'u1', email: 'a@b.bf' });
  });

  it('inscrit avec le nom affiché et la page de confirmation, adresse nettoyée', async () => {
    const { client, auth } = stubClient();
    const result = await createSupabaseAuthGateway(client).signUp({
      email: ' a@b.bf ',
      password: 'Abcdefghi1',
      displayName: ' Awa ',
      redirectTo: 'https://app.test/auth/confirmation',
    });
    expect(result).toEqual({ ok: true });
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'a@b.bf',
      password: 'Abcdefghi1',
      options: { emailRedirectTo: 'https://app.test/auth/confirmation', data: { display_name: 'Awa' } },
    });
  });

  it('ne révèle pas qu’une adresse a déjà un compte ou n’en a pas', async () => {
    const exists = stubClient({ signUp: vi.fn(async () => ({ data: {}, error: new AuthApiError('x', 422, 'user_already_exists') })) });
    expect(await createSupabaseAuthGateway(exists.client).signUp({ email: 'a@b.bf', password: 'x', displayName: 'x', redirectTo: 'x' })).toEqual({ ok: true });
    const unknown = stubClient({ resetPasswordForEmail: vi.fn(async () => ({ data: {}, error: new AuthApiError('x', 404, 'user_not_found') })) });
    expect(await createSupabaseAuthGateway(unknown.client).requestPasswordReset('a@b.bf', 'x')).toEqual({ ok: true });
  });

  it('traduit les erreurs et échange le code PKCE', async () => {
    const { client, auth } = stubClient({
      signInWithPassword: vi.fn(async () => ({ data: {}, error: new AuthApiError('x', 400, 'invalid_credentials') })),
    });
    const gateway = createSupabaseAuthGateway(client);
    expect(await gateway.signIn('a@b.bf', 'x')).toEqual({ ok: false, error: 'invalid_credentials' });
    expect(await gateway.exchangeCode('code-1')).toEqual({ ok: true });
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('code-1');
  });

  it('déconnecte localement, même si le réseau échoue', async () => {
    const signOut = vi.fn().mockResolvedValueOnce({ error: new AuthRetryableFetchError('réseau', 0) }).mockResolvedValue({ error: null });
    const { client } = stubClient({ signOut });
    await createSupabaseAuthGateway(client).signOut();
    expect(signOut).toHaveBeenCalledTimes(2);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('hors connexion, garde le compte d’une session expirée enregistrée sur l’appareil ; sinon déconnecté', async () => {
    const offline = stubClient({
      getSession: vi.fn(async () => ({ data: { session: null }, error: new AuthRetryableFetchError('réseau', 0) })),
    });
    const stored = { id: 'u1', email: 'a@b.bf' };
    expect(await createSupabaseAuthGateway(offline.client, { readStoredUser: () => stored }).currentUser()).toEqual(stored);
    expect(await createSupabaseAuthGateway(offline.client).currentUser()).toBeNull();
    // Refus du serveur (session révoquée) : jamais de compte relu sur l'appareil.
    const revoked = stubClient({
      getSession: vi.fn(async () => ({ data: { session: null }, error: new AuthApiError('x', 400, 'refresh_token_not_found') })),
    });
    expect(await createSupabaseAuthGateway(revoked.client, { readStoredUser: () => stored }).currentUser()).toBeNull();
  });

  it('lit seulement le compte de la session enregistrée, jamais sans jeton de renouvellement', () => {
    const session = (extra: object) => JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: 1, user: { id: 'u1', email: 'a@b.bf' }, ...extra });
    expect(storedSessionUser(session({}))).toEqual({ id: 'u1', email: 'a@b.bf' });
    expect(storedSessionUser(session({ user: { id: 'u2' } }))).toEqual({ id: 'u2', email: null });
    expect(storedSessionUser(session({ refresh_token: '' }))).toBeNull();
    expect(storedSessionUser(session({ user: null }))).toBeNull();
    expect(storedSessionUser('{pas du json')).toBeNull();
    expect(storedSessionUser('null')).toBeNull();
    expect(storedSessionUser(null)).toBeNull();
  });

  it('ignore l’événement initial (état donné par currentUser) et transmet les changements suivants', () => {
    let emit: (event: string, session: unknown) => void = () => undefined;
    const { client } = stubClient({
      onAuthStateChange: vi.fn((cb: typeof emit) => {
        emit = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
    });
    const seen: unknown[] = [];
    createSupabaseAuthGateway(client).subscribe((user) => seen.push(user));
    emit('INITIAL_SESSION', null);
    emit('SIGNED_IN', { user: { id: 'u1', email: 'a@b.bf' } });
    emit('SIGNED_OUT', null);
    expect(seen).toEqual([{ id: 'u1', email: 'a@b.bf' }, null]);
  });

  it('se désabonne des changements de session', () => {
    const unsubscribe = vi.fn();
    const { client } = stubClient({ onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe } } })) });
    createSupabaseAuthGateway(client).subscribe(() => undefined)();
    expect(unsubscribe).toHaveBeenCalled();
  });
});

describe('liens reçus par e-mail', () => {
  it('n’échange un code qu’une seule fois', async () => {
    const auth = new FakeAuth();
    const account = auth.addAccount('a@b.bf', 'Abcdefghi1', { confirmed: false });
    auth.codes.set('code-unique', account.id);
    const [a, b] = await Promise.all([exchangeOnce(auth, 'code-unique'), exchangeOnce(auth, 'code-unique')]);
    expect(a).toEqual({ ok: true });
    expect(b).toEqual({ ok: true });
    expect(auth.callsOf('exchangeCode')).toHaveLength(1);
  });

  it('lit l’erreur renvoyée dans les paramètres ou le fragment', () => {
    expect(linkErrorFrom('?error=access_denied&error_code=otp_expired', '')).toBe('otp_expired');
    expect(linkErrorFrom('', '#error=access_denied&error_description=expire')).toBe('access_denied');
    expect(linkErrorFrom('?code=abc', '')).toBeNull();
  });
});
