// @vitest-environment node
import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { createSupabaseAccountRepository } from './account';
import { createSupabaseAdminRepository } from './admin';
import { createSupabaseAuditRepository } from './audits';
import { createSupabaseBrandRepository } from './brand';
import { createSupabaseNotificationRepository } from './notifications';
import { createSupabasePlanRepository } from './plans';
import { createSupabaseProfileRepository } from './profiles';
import { createSupabaseSettingsRepository } from './versions';
import { createSupabaseWorkspaceDetailRepository } from './workspace-detail';
import { createSupabaseWorkspaceRepository } from './workspaces';

/**
 * Contrat des lectures avec la base (ADR-0053) : chaque méthode de chaque dépôt est appelée avec un client qui note
 * les requêtes GET sans rien envoyer. La liste (table, colonnes et imbrications) est figée dans
 * tests/fixtures/rest/web-selects.json, que la CI rejoue contre l'API de la pile Supabase locale
 * (scripts/check-rest-selects.mjs) : une imbrication que la base refuse (PGRST200) fait échouer la CI.
 * Mise à jour : UPDATE_REST_FIXTURES=1 pnpm --filter @strateo/web exec vitest run src/data/rest-contract.test.ts
 */
// Fonctions de Node chargées à l'exécution (l'application Web n'embarque pas les types de Node).
type NodeFs = { readFileSync(path: string, encoding: 'utf8'): string; writeFileSync(path: string, data: string): void };
const node = (globalThis as unknown as { process: { cwd(): string; env: Record<string, string | undefined> } }).process;
const FIXTURE = `${node.cwd()}/../../tests/fixtures/rest/web-selects.json`;
const ID = '00000000-0000-4000-8000-000000000001';

async function captureSelects(): Promise<string[]> {
  const seen = new Set<string>();
  const fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const table = url.pathname.replace(/^\/rest\/v1\//, '');
    const select = url.searchParams.get('select');
    if (url.pathname.startsWith('/rest/v1/') && !table.startsWith('rpc/') && select) seen.add(`${table}?select=${select}`);
    return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const client = createClient('http://contrat.local', 'cle-publique', { global: { fetch }, auth: { persistSession: false } });
  const repositories: object[] = [
    createSupabaseAccountRepository(client),
    createSupabaseAdminRepository(client),
    createSupabaseAuditRepository(client),
    createSupabaseBrandRepository(client),
    createSupabaseNotificationRepository(client),
    createSupabasePlanRepository(client),
    createSupabaseProfileRepository(client),
    createSupabaseSettingsRepository(client),
    createSupabaseWorkspaceDetailRepository(client),
    createSupabaseWorkspaceRepository(client),
  ];
  for (const repo of repositories) {
    for (const [name, fn] of Object.entries(repo)) {
      if (typeof fn !== 'function' || /^(save|remove|create|update|delete|set|mark|add|upsert|archive|restore|rename|accept|invite|export)/i.test(name)) continue;
      for (const args of [Array<unknown>(4).fill(ID), [[ID], ID, ID]]) {
        try {
          await (fn as (...a: unknown[]) => Promise<unknown>)(...args);
        } catch {
          // Réponse vide ou arguments approximatifs : seule la requête envoyée compte ici.
        }
      }
    }
  }
  return [...seen].sort();
}

describe('contrat des lectures avec la base (ADR-0053)', () => {
  it('requêtes du Web identiques à la liste rejouée par la CI contre la base', async () => {
    const selects = await captureSelects();
    expect(selects.length).toBeGreaterThan(10);
    const moduleName = 'node:fs';
    const fs = (await import(/* @vite-ignore */ moduleName)) as NodeFs;
    if (node.env.UPDATE_REST_FIXTURES === '1') fs.writeFileSync(FIXTURE, `${JSON.stringify(selects, null, 2)}\n`);
    expect(selects).toEqual(JSON.parse(fs.readFileSync(FIXTURE, 'utf8')) as string[]);
  });
});
