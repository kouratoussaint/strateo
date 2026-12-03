// Liaison avec Supabase (Deno) : configuration Facebook lue dans les secrets des Edge Functions et remises
// temporaires (table facebook_handoffs, clé secret du serveur). ADR-0056.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { FacebookConfig, HandoffStore } from './handler.ts';

export function facebookConfig(supabaseUrl: string): FacebookConfig {
  return {
    appId: Deno.env.get('FACEBOOK_APP_ID') || undefined,
    appSecret: Deno.env.get('FACEBOOK_APP_SECRET') || undefined,
    configId: Deno.env.get('FACEBOOK_CONFIG_ID') || undefined,
    redirectUri: `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/facebook-callback`,
  };
}

export function handoffStore(server: SupabaseClient): HandoffStore {
  return {
    async get(nonce, user) {
      const { data, error } = await server
        .from('facebook_handoffs')
        .select('sealed, expires_at')
        .eq('nonce', nonce)
        .eq('user_id', user)
        .maybeSingle();
      if (error || !data) return null;
      return { sealed: data.sealed as string, expiresAt: Date.parse(data.expires_at as string) };
    },
    async put(nonce, user, sealed, expiresAt) {
      const { error } = await server.rpc('put_facebook_handoff', {
        p_nonce: nonce,
        p_user: user,
        p_sealed: sealed,
        p_expires_at: new Date(expiresAt).toISOString(),
      });
      if (error) throw new Error('remise non enregistrée');
    },
    async remove(nonce, user) {
      await server.from('facebook_handoffs').delete().eq('nonce', nonce).eq('user_id', user);
    },
  };
}
