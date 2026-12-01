// Edge Function ai-gateway (Deno) — ADR-0006, ADR-0016.
// Seul point d'accès à l'IA : clés des fournisseurs côté serveur, consentement, quotas atomiques, cache,
// sortie validée par contrat strict. IA désactivée par défaut : réponse « mode Core ».
import { createClient } from '@supabase/supabase-js';
import { AccessDenied, configFromEnv, handleAnalysis, type GatewayDeps } from '../_shared/ai/gateway.ts';
import type { ModelConfig } from '../_shared/ai/providers.ts';
import { parseRequest } from '../_shared/ai/request.ts';

const MAX_BODY = 256 * 1024;

function cors(origin: string | null): Record<string, string> {
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = origin !== null && allowed.includes(origin);
  return {
    ...(ok ? { 'access-control-allow-origin': origin! } : {}),
    'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info',
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'origin',
  };
}

const json = (status: number, body: unknown, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'content-type': 'application/json; charset=utf-8' } });

Deno.serve(async (req) => {
  const headers = cors(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return json(405, { error: 'méthode non autorisée' }, headers);

  const url = Deno.env.get('SUPABASE_URL');
  const publishable = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');
  const secret = Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = req.headers.get('authorization');
  if (!url || !publishable || !secret) return json(500, { error: 'configuration serveur incomplète' }, headers);
  if (!authorization?.startsWith('Bearer ')) return json(401, { error: 'authentification requise' }, headers);

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(413, { error: 'requête trop volumineuse' }, headers);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: 'JSON invalide' }, headers);
  }
  const parsed = parseRequest(body);
  if (!parsed.ok) return json(400, { error: parsed.error }, headers);

  // Client « utilisateur » : RLS appliquée (appartenance, consentement). Client « serveur » : cache, quotas, journaux.
  const user = createClient(url, publishable, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const server = createClient(url, secret, { auth: { persistSession: false } });
  const { data: auth, error: authError } = await user.auth.getUser();
  if (authError || !auth.user) return json(401, { error: 'session invalide' }, headers);
  const userId = auth.user.id;

  const deps: GatewayDeps = {
    async isMember(workspaceId) {
      const { data } = await user.from('workspaces').select('id').eq('id', workspaceId).maybeSingle();
      return data !== null;
    },
    async flagEnabled(key) {
      const { data } = await server.from('feature_flags').select('enabled').eq('key', key).maybeSingle();
      return data?.enabled === true;
    },
    async enabledModel() {
      const { data } = await server.from('ai_models').select('*').eq('enabled', true).order('id').limit(1).maybeSingle();
      return (data as ModelConfig | null) ?? null;
    },
    async hasConsent(workspaceId, purpose) {
      const { data } = await user.rpc('has_consent', { p_workspace: workspaceId, p_purpose: purpose });
      return data === true;
    },
    async cacheGet(workspaceId, hash, provider, model, version) {
      const { data } = await server
        .from('analysis_cache')
        .select('result')
        .match({ workspace_id: workspaceId, input_hash: hash, provider, model, engine_version: version })
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      return data?.result ?? null;
    },
    async cachePut(workspaceId, hash, provider, model, version, result, expiresAt) {
      await server.from('analysis_cache').upsert(
        { workspace_id: workspaceId, input_hash: hash, provider, model, engine_version: version, result, expires_at: expiresAt.toISOString() },
        { onConflict: 'workspace_id,input_hash,provider,model,engine_version' },
      );
    },
    async consumeQuota(scope, workspaceId, uid, provider, limit) {
      const { data, error } = await server.rpc('consume_ai_quota', {
        p_scope: scope,
        p_workspace: workspaceId,
        p_user: uid,
        p_provider: provider,
        p_limit: limit,
        p_units: 1,
      });
      return !error && data === true;
    },
    async log(e) {
      // Comptages seulement : aucun contenu, prompt ou réponse n'est journalisé.
      await server.from('ai_usage_logs').insert({
        workspace_id: e.workspaceId,
        user_id: e.userId,
        provider: e.provider,
        model: e.model,
        outcome: e.outcome,
        input_units: e.inputUnits,
        output_units: e.outputUnits,
      });
    },
    fetch: (input, init) => fetch(input, init),
    now: () => new Date(),
  };

  try {
    const result = await handleAnalysis(userId, parsed.value, configFromEnv((n) => Deno.env.get(n)), deps);
    return json(200, result, headers);
  } catch (e) {
    if (e instanceof AccessDenied) return json(403, { error: e.message }, headers);
    return json(500, { error: 'erreur interne' }, headers);
  }
});
