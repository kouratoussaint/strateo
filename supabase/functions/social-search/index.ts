// Edge Function social-search (Deno) — ADR-0048, ADR-0056.
// Recherche d'un profil et lecture de ses données par les API officielles (YouTube Data API v3, Graph API de Meta) :
// clés et secrets côté serveur seulement, compte Stratéo connecté requis, quotas quotidiens atomiques. Seule la
// connexion Facebook en cours est conservée (jeton chiffré, 15 minutes au plus, table facebook_handoffs).
import { createClient } from '@supabase/supabase-js';
import { type Connector, handleSocialRequest, parseSocialRequest } from '../_shared/social/handler.ts';
import { facebookConfig, handoffStore } from '../_shared/social/supabase.ts';

const MAX_BODY = 4 * 1024;

function cors(origin: string | null): Record<string, string> {
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const ok = origin !== null && allowed.includes(origin);
  return {
    ...(ok ? { 'access-control-allow-origin': origin! } : {}),
    'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info',
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'origin',
  };
}

const json = (status: number, body: unknown, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

Deno.serve(async (req) => {
  const headers = cors(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return json(405, { error: 'invalid' }, headers);

  const url = Deno.env.get('SUPABASE_URL');
  const publishable = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');
  const secret = Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = req.headers.get('authorization');
  if (!url || !publishable || !secret) return json(503, { error: 'unavailable' }, headers);
  if (!authorization?.startsWith('Bearer ')) return json(401, { error: 'auth' }, headers);

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(400, { error: 'invalid' }, headers);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: 'invalid' }, headers);
  }
  const request = parseSocialRequest(body);
  if (!request) return json(400, { error: 'invalid' }, headers);

  const user = createClient(url, publishable, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: auth, error: authError } = await user.auth.getUser();
  if (authError || !auth.user) return json(401, { error: 'auth' }, headers);
  const userId = auth.user.id;
  const server = createClient(url, secret, { auth: { persistSession: false } });

  const result = await handleSocialRequest(request, {
    apiKey: Deno.env.get('YOUTUBE_API_KEY'),
    fetch: (input, init) => fetch(input, init),
    user: userId,
    allowedOrigins: (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((o) => o.trim()).filter(Boolean),
    facebook: facebookConfig(url),
    handoffs: handoffStore(server),
    async consume(connector: Connector, scope, limit) {
      const { data, error } = await server.rpc('consume_connector_quota', {
        p_connector: connector,
        p_scope: scope,
        p_user: scope === 'user' ? userId : null,
        p_limit: limit,
        p_units: 1,
      });
      return !error && data === true;
    },
  });
  return json(result.status, result.body, headers);
});
