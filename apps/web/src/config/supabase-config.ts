/**
 * Configuration publique du client Supabase (ADR-0002, ADR-0008) : URL du projet et clé « publishable ».
 * Aucune clé secrète n'est acceptée côté client : une clé « sb_secret_… » ou un JWT service_role
 * est refusé avant toute création de client, même si une variable d'environnement le fournit par erreur.
 */
export type SupabasePublicConfig = { readonly url: string; readonly publishableKey: string };

export type ConfigProblem = 'missing' | 'invalid_url' | 'secret_key' | 'invalid_key';

export type ConfigCheck =
  | { readonly ok: true; readonly config: SupabasePublicConfig }
  | { readonly ok: false; readonly problem: ConfigProblem };

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function jwtRole(token: string): string | null {
  const parts = token.split('.');
  const payloadPart = parts[1];
  if (parts.length !== 3 || payloadPart === undefined) return null;
  try {
    const json = atob(payloadPart.replace(/-/g, '+').replace(/_/g, '/'));
    const payload: unknown = JSON.parse(json);
    if (typeof payload === 'object' && payload !== null && 'role' in payload && typeof payload.role === 'string') {
      return payload.role;
    }
  } catch {
    return null;
  }
  return null;
}

export function checkSupabaseConfig(url: unknown, key: unknown): ConfigCheck {
  if (typeof url !== 'string' || typeof key !== 'string' || url.trim() === '' || key.trim() === '') {
    return { ok: false, problem: 'missing' };
  }
  const trimmedKey = key.trim();
  if (trimmedKey.startsWith('sb_secret_')) return { ok: false, problem: 'secret_key' };
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return { ok: false, problem: 'invalid_url' };
  }
  const local = LOCAL_HOSTS.has(parsed.hostname);
  const schemeOk = parsed.protocol === 'https:' || (parsed.protocol === 'http:' && local);
  if (!schemeOk || parsed.username !== '' || parsed.password !== '' || parsed.search !== '' || parsed.hash !== '') {
    return { ok: false, problem: 'invalid_url' };
  }
  if (parsed.pathname !== '/' && parsed.pathname !== '') return { ok: false, problem: 'invalid_url' };

  if (trimmedKey.startsWith('sb_publishable_')) {
    if (!/^sb_publishable_[A-Za-z0-9_-]{8,}$/.test(trimmedKey)) return { ok: false, problem: 'invalid_key' };
  } else {
    // Ancienne clé « anon » (JWT) : acceptée seulement si son rôle est bien « anon ».
    const role = jwtRole(trimmedKey);
    if (role === 'service_role') return { ok: false, problem: 'secret_key' };
    if (role !== 'anon') return { ok: false, problem: 'invalid_key' };
  }
  return { ok: true, config: { url: parsed.origin, publishableKey: trimmedKey } };
}

export const CONFIG_PROBLEM_MESSAGES: Readonly<Record<ConfigProblem, string>> = {
  missing: 'L’adresse du projet Supabase et la clé publique ne sont pas configurées pour ce build.',
  invalid_url: 'L’adresse du projet Supabase est invalide (HTTPS obligatoire, sans chemin ni paramètre).',
  secret_key: 'Une clé secrète a été fournie au client : elle est refusée. Seule la clé « publishable » est autorisée.',
  invalid_key: 'La clé publique Supabase est invalide.',
};
