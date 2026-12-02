// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildServiceWorker, type BuiltFile, type ServiceWorkerOptions } from './plugin';

const template = readFileSync(new URL('./sw-template.js', import.meta.url), 'utf8');
const options: ServiceWorkerOptions = {
  onDemandModules: [/\/src\/report\/download\.ts$/],
  onDemandPaths: [/^\/pdf\//],
  ignoredPaths: [/^\/sounds\//],
};
const files: BuiltFile[] = [
  { path: '/index.html', content: '<html>' },
  { path: '/assets/index-abc.js', content: 'js' },
  { path: '/assets/index-abc.js.map', content: 'map' },
  { path: '/assets/Page-def.js', content: 'page', dynamicEntry: '/app/src/pages/Page.tsx' },
  { path: '/assets/download-123.js', content: 'pdf', dynamicEntry: '/app/src/report/download.ts' },
  { path: '/pdf/Inter-Regular.ttf', content: new Uint8Array([4, 5]) },
  { path: '/pdf/OFL.txt', content: 'licence' },
  { path: '/_headers', content: 'h' },
  { path: '/sounds/success.wav', content: new Uint8Array([1, 2, 3]) },
  { path: '/icon-192.png', content: new Uint8Array([7]) },
];

const listOf = (source: string, name: string) => JSON.parse(new RegExp(`const ${name} = (\\[.*?\\]);`, 's').exec(source)?.[1] ?? '[]') as string[];
const versionOf = (source: string) => /const VERSION = '([0-9a-f]+)';/.exec(source)?.[1];

describe('génération du service worker', () => {
  it('application préchargée ; rapport PDF à la demande ; sons, cartes de source et fichiers techniques ignorés', () => {
    const source = buildServiceWorker(template, files, options);
    expect(listOf(source, 'PRECACHE')).toEqual(['/', '/assets/index-abc.js', '/assets/Page-def.js', '/icon-192.png']);
    expect(listOf(source, 'ON_DEMAND')).toEqual(['/assets/download-123.js', '/pdf/Inter-Regular.ttf']);
    expect(source).not.toMatch(/sounds\/|\.js\.map|_headers|OFL/);
    expect(versionOf(source)).toMatch(/^[0-9a-f]{16}$/);
  });

  it('version stable pour les mêmes fichiers, nouvelle si un contenu change (même nom)', () => {
    const a = versionOf(buildServiceWorker(template, files, options));
    expect(versionOf(buildServiceWorker(template, [...files].reverse(), options))).toBe(a);
    const changed = files.map((f) => (f.path === '/pdf/Inter-Regular.ttf' ? { ...f, content: new Uint8Array([9]) } : f));
    expect(versionOf(buildServiceWorker(template, changed, options))).not.toBe(a);
    // Un son ignoré ne change pas la version.
    const sound = files.map((f) => (f.path === '/sounds/success.wav' ? { ...f, content: new Uint8Array([0]) } : f));
    expect(versionOf(buildServiceWorker(template, sound, options))).toBe(a);
  });
});

type Event = {
  request?: { url: string; mode: string; method: string };
  waitUntil: (p: Promise<unknown>) => void;
  respondWith: (r: Promise<unknown>) => void;
};

/** Exécute le service worker généré dans un environnement simulé (caches, réseau). */
function runWorker(network: (url: string) => Promise<{ status: number; body: string }>) {
  const handlers = new Map<string, (event: Event) => void>();
  const stores = new Map<string, Map<string, unknown>>([['strateo-ancien', new Map()], ['autre-app', new Map()]]);
  const requests: string[] = [];
  const fetchFn = async (req: string | { url: string }) => {
    const url = typeof req === 'string' ? new URL(req, 'https://app.test').href : req.url;
    requests.push(url);
    const r = await network(url);
    return { ...r, clone: () => ({ ...r, cached: true }) };
  };
  const storeOf = (name: string) => {
    const store = stores.get(name) ?? new Map<string, unknown>();
    stores.set(name, store);
    return store;
  };
  const caches = {
    open: async (name: string) => {
      const store = storeOf(name);
      return {
        addAll: async (urls: string[]) => {
          for (const u of urls) store.set(u, await fetchFn(u));
        },
        match: async (path: string) => store.get(path),
        put: async (path: string, response: unknown) => void store.set(path, response),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (path: string, opts: { cacheName: string }) => stores.get(opts.cacheName)?.get(path),
  };
  const self = {
    location: { origin: 'https://app.test' },
    clients: { claim: async () => undefined },
    addEventListener: (type: string, h: (event: Event) => void) => handlers.set(type, h),
  };
  const source = buildServiceWorker(template, files, options);
  // eslint-disable-next-line no-new-func -- test seulement : exécute le service worker produit par le build.
  new Function('self', 'caches', 'fetch', source)(self, caches, fetchFn);
  const cacheName = `strateo-${versionOf(source)}`;
  const dispatch = async (type: string, request?: Event['request']) => {
    let waited: Promise<unknown> | undefined;
    let responded: Promise<unknown> | undefined;
    handlers.get(type)?.({ request, waitUntil: (p) => (waited = p), respondWith: (r) => (responded = r) });
    await waited;
    return responded === undefined ? 'non intercepté' : ((await responded) as { body: string } | undefined)?.body;
  };
  return { stores, requests, cacheName, dispatch, cache: () => storeOf(cacheName) };
}

const get = (url: string, mode = 'cors', method = 'GET') => ({ url, mode, method });

describe('comportement du service worker', () => {
  it('installation : application préchargée ; activation : anciennes versions de Stratéo seulement supprimées', async () => {
    const w = runWorker(async (url) => ({ status: 200, body: `réseau:${new URL(url).pathname}` }));
    await w.dispatch('install');
    expect([...w.cache().keys()]).toEqual(['/', '/assets/index-abc.js', '/assets/Page-def.js', '/icon-192.png']);
    await w.dispatch('activate');
    expect([...w.stores.keys()].sort()).toEqual(['autre-app', w.cacheName].sort());
  });

  it('page : réseau d’abord, application en cache sans réseau ; fichiers : cache d’abord ; API et écritures jamais interceptées', async () => {
    let online = true;
    const w = runWorker(async (url) => {
      if (!online) throw new TypeError('Failed to fetch');
      return { status: 200, body: `réseau:${new URL(url).pathname}` };
    });
    await w.dispatch('install');
    expect(await w.dispatch('fetch', get('https://app.test/espaces/1', 'navigate'))).toBe('réseau:/espaces/1');
    online = false;
    expect(await w.dispatch('fetch', get('https://app.test/espaces/1', 'navigate'))).toBe('réseau:/');
    expect(await w.dispatch('fetch', get('https://app.test/assets/index-abc.js'))).toBe('réseau:/assets/index-abc.js');
    expect(await w.dispatch('fetch', get('https://projet.supabase.co/rest/v1/audits'))).toBe('non intercepté');
    expect(await w.dispatch('fetch', get('https://app.test/assets/index-abc.js', 'cors', 'POST'))).toBe('non intercepté');
    expect(await w.dispatch('fetch', get('https://app.test/sounds/success.wav'))).toBe('non intercepté');
  });

  it('rapport PDF : téléchargé à la première utilisation, puis disponible sans réseau ; réponse partielle jamais gardée', async () => {
    let online = true;
    let status = 206;
    const w = runWorker(async (url) => {
      if (!online) throw new TypeError('Failed to fetch');
      return { status, body: `réseau:${new URL(url).pathname}` };
    });
    await w.dispatch('install');
    expect(w.cache().has('/assets/download-123.js')).toBe(false);
    await w.dispatch('fetch', get('https://app.test/assets/download-123.js'));
    expect(w.cache().has('/assets/download-123.js')).toBe(false);
    status = 200;
    await w.dispatch('fetch', get('https://app.test/assets/download-123.js'));
    expect(w.cache().has('/assets/download-123.js')).toBe(true);
    online = false;
    expect(await w.dispatch('fetch', get('https://app.test/assets/download-123.js'))).toBe('réseau:/assets/download-123.js');
  });
});
