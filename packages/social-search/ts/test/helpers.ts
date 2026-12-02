/** Faux YouTube Data API : réponses par chemin (une réponse fixe, ou une suite de réponses), appels enregistrés. */
export const ID_A = 'UCaaaaaaaaaaaaaaaaaaaaaa';
export const ID_B = 'UCbbbbbbbbbbbbbbbbbbbbbb';

type Reply = { status?: number; body?: unknown; raw?: string; throws?: boolean } | Record<string, unknown>;
type Routes = Partial<Record<'search' | 'channels' | 'playlistItems' | 'videos', Reply | Reply[]>>;

export function fakeYoutube(routes: Routes) {
  const calls: string[] = [];
  const seen: Record<string, number> = {};
  const fetch = async (input: string): Promise<Response> => {
    calls.push(input);
    const path = new URL(input).pathname.split('/').pop() as keyof Routes;
    const route = routes[path];
    if (route === undefined) throw new Error(`appel inattendu : ${path}`);
    const n = seen[path] ?? 0;
    seen[path] = n + 1;
    const reply = (Array.isArray(route) ? (route[Math.min(n, route.length - 1)] as Reply) : route) as Record<string, unknown>;
    if (reply.throws === true) throw new TypeError('réseau indisponible');
    const explicit = 'status' in reply || 'raw' in reply;
    const status = typeof reply.status === 'number' ? reply.status : 200;
    const text = typeof reply.raw === 'string' ? reply.raw : JSON.stringify(explicit ? (reply.body ?? {}) : reply);
    return new Response(text, { status, headers: { 'content-type': 'application/json' } });
  };
  return { fetch, calls, paths: () => calls.map((c) => new URL(c).pathname.split('/').pop()) };
}

export function channel(
  id: string,
  o: { title?: string; customUrl?: string; hidden?: boolean; keywords?: string; banner?: boolean; country?: string } = {},
) {
  return {
    id,
    snippet: { title: o.title ?? 'Chaîne', description: 'Pagnes et tenues sur mesure.', customUrl: o.customUrl, country: o.country },
    statistics: { subscriberCount: '1500', hiddenSubscriberCount: o.hidden === true, videoCount: '12', viewCount: '90000' },
    contentDetails: { relatedPlaylists: { uploads: `UU${id.slice(2)}` } },
    brandingSettings: {
      channel: o.keywords === undefined ? {} : { keywords: o.keywords },
      ...(o.banner === undefined ? {} : { image: o.banner ? { bannerExternalUrl: 'https://yt3.example/banniere' } : {} }),
    },
  };
}

export function playlistPage(items: [string, string][], next?: string) {
  return {
    items: items.map(([videoId, at]) => ({ contentDetails: { videoId, videoPublishedAt: at } })),
    ...(next ? { nextPageToken: next } : {}),
  };
}

export function video(id: string, at: string, o: { likes?: null; comments?: null } = {}) {
  return {
    id,
    snippet: { publishedAt: at, title: `Vidéo ${id}`, description: 'Nouvelle collection #wax', tags: ['wax', 'mode'] },
    contentDetails: { duration: 'PT1M35S' },
    statistics: {
      viewCount: '300',
      ...(o.likes === null ? {} : { likeCount: '25' }),
      ...(o.comments === null ? {} : { commentCount: '4' }),
    },
  };
}
