// Edge Function facebook-callback (Deno) — ADR-0056.
// Adresse de retour déclarée dans l'application Meta. Appelée par le navigateur après la fenêtre de connexion de
// Facebook, sans compte Stratéo (vérification JWT désactivée) : seul l'état signé par social-search désigne la
// personne. Le code est échangé contre un jeton, chiffré et remis pour 15 minutes, puis le navigateur est renvoyé vers
// l'application. Aucune page n'est servie ici.
import { createClient } from '@supabase/supabase-js';
import { handleFacebookCallback } from '../_shared/social/handler.ts';
import { facebookConfig, handoffStore } from '../_shared/social/supabase.ts';

const text = (status: number, body: string) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

Deno.serve(async (req) => {
  if (req.method !== 'GET') return text(405, 'Méthode non prise en charge.');
  const url = Deno.env.get('SUPABASE_URL');
  const secret = Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !secret) return text(503, 'Service indisponible.');
  const params = new URL(req.url).searchParams;
  if ([...params.keys()].join('').length > 50 || (params.get('code') ?? '').length > 1000) return text(400, 'Requête invalide.');
  const server = createClient(url, secret, { auth: { persistSession: false } });
  const result = await handleFacebookCallback(params, {
    facebook: facebookConfig(url),
    handoffs: handoffStore(server),
    fetch: (input, init) => fetch(input, init),
  });
  if (result.location) {
    return new Response(null, { status: 302, headers: { location: result.location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  }
  if (result.ok) return text(200, 'Connexion Facebook réussie. Fermez cette page pour revenir dans Stratéo : vos Pages y apparaissent.');
  return text(400, 'Connexion Facebook annulée ou expirée. Fermez cette page, revenez dans Stratéo et réessayez.');
});
