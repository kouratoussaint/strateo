/** Réseaux pris en charge (table social_accounts) et domaines officiels de leurs profils. */
export const PLATFORMS = ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube'] as const;
export type Platform = (typeof PLATFORMS)[number];

const DOMAINS: Readonly<Record<Platform, readonly string[]>> = {
  Facebook: ['facebook.com', 'fb.com'],
  Instagram: ['instagram.com'],
  TikTok: ['tiktok.com'],
  LinkedIn: ['linkedin.com'],
  YouTube: ['youtube.com', 'youtu.be'],
};

export const PROFILE_URL_MAX = 500;
export const HANDLE_MAX = 100;

export type ProfileUrlCheck =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly reason: 'invalid' | 'https' | 'domain' | 'too_long' | 'no_path' };

/**
 * Adresse de référence d'un profil public. Elle est seulement enregistrée, jamais consultée par le serveur
 * (aucun risque SSRF) ; les paramètres et fragments (souvent du suivi) sont retirés.
 */
export function checkProfileUrl(platform: Platform, raw: string): ProfileUrlCheck {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (url.protocol !== 'https:') return { ok: false, reason: 'https' };
  if (url.username || url.password || url.port) return { ok: false, reason: 'invalid' };
  const host = url.hostname.toLowerCase();
  const allowed = DOMAINS[platform].some((d) => host === d || host.endsWith(`.${d}`));
  if (!allowed) return { ok: false, reason: 'domain' };
  const path = url.pathname.replace(/\/+$/, '');
  if (path === '' || path === '/') return { ok: false, reason: 'no_path' };
  const clean = `https://${host}${path}`;
  if (clean.length > PROFILE_URL_MAX) return { ok: false, reason: 'too_long' };
  return { ok: true, url: clean };
}

export const PROFILE_URL_MESSAGES: Readonly<Record<Exclude<ProfileUrlCheck, { ok: true }>['reason'], string>> = {
  invalid: 'Adresse invalide. Copiez l’adresse complète du profil, par exemple https://www.instagram.com/votre.compte.',
  https: 'L’adresse doit commencer par https://.',
  domain: 'Cette adresse n’appartient pas au réseau choisi.',
  too_long: `Adresse trop longue (${PROFILE_URL_MAX} caractères au maximum).`,
  no_path: 'Indiquez l’adresse du profil lui-même, pas seulement celle du réseau.',
};

/** Identifiant affiché, déduit de l'adresse quand c'est sans ambiguïté (ex. instagram.com/compte → @compte). */
export function handleFromUrl(platform: Platform, url: string): string | null {
  const segments = new URL(url).pathname.split('/').filter(Boolean);
  const first = segments[0];
  if (!first) return null;
  if (platform === 'TikTok' || platform === 'YouTube') return first.startsWith('@') ? first.slice(0, HANDLE_MAX) : null;
  if (platform === 'Instagram') return `@${first}`.slice(0, HANDLE_MAX);
  return null;
}
