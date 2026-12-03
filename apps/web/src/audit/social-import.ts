import type { FacebookRead, SocialRead } from '../data/social-search';
import { emptyDraft, type AuditDraft, type PostDraft } from './draft';
import { addDays, zonedFromUtcMs } from './time';

/** Ce qui a été versé dans la saisie, pour l'annoncer à la personne. */
export type SocialImportSummary = {
  readonly platform: 'YouTube' | 'Facebook';
  readonly name: string;
  /** Vidéos (YouTube) ou publications (Facebook) de la période. */
  readonly postsInPeriod: number;
  /** Vues uniques lues (Facebook, Page connectée). */
  readonly viewers: boolean;
  readonly complete: boolean;
  readonly subscribersHidden: boolean;
  /** Période terminée avant la lecture : le nombre actuel d'abonnés ne décrit pas sa fin, il n'est pas repris. */
  readonly subscribersOutdated: boolean;
};

/**
 * Données publiques lues par l'API officielle (ADR-0048) versées dans la saisie : profil (nom, description, bannière),
 * abonnés (seulement si la période va jusqu'à la lecture), vidéos de la période (date locale de l'espace). Source « API » (fiabilité 1) ; une valeur masquée ou absente
 * reste vide (N/D), jamais 0 ; une modification à la main fera repasser le bloc en « saisie ». Parité Dart.
 */
export function applySocialRead(d: AuditDraft, read: SocialRead, timezone: string): { draft: AuditDraft; summary: SocialImportSummary } {
  const p = read.profile;
  const day = read.fetchedAt.slice(0, 10);
  const via = `par l’API officielle YouTube le ${day} (chaîne « ${p.name} »${p.handle ? `, ${p.handle}` : ''})`;
  const blank = emptyDraft({ type: d.type, platform: 'YouTube', periodStart: d.periodStart, periodEnd: d.periodEnd }).profile;
  const outdated = d.periodEnd < addDays(day, -1);
  const items: PostDraft[] = [];
  for (const v of read.videos) {
    const local = zonedFromUtcMs(Date.parse(v.publishedAt), timezone);
    if (local.date < d.periodStart || local.date > d.periodEnd) continue;
    items.push({
      key: `yt-${v.id}`,
      date: local.date,
      time: local.time,
      format: 'video',
      caption: [v.title, v.description].filter((t) => t.trim() !== '').join('\n\n'),
      reactions: v.likes === null ? '' : String(v.likes),
      comments: v.comments === null ? '' : String(v.comments),
      shares: '',
      saves: '',
      reach: '',
    });
  }
  items.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const draft: AuditDraft = {
    ...d,
    platform: 'YouTube',
    accountId: null,
    profile: {
      ...blank,
      enabled: true,
      source: 'api',
      text: {
        ...blank.text,
        name: { value: p.name, absent: false },
        bio: p.description.trim() === '' ? { value: '', absent: true } : { value: p.description.trim(), absent: false },
      },
      flags: { ...blank.flags, coverPresent: p.bannerPresent === null ? 'unknown' : p.bannerPresent ? 'yes' : 'no' },
      importLabel: `profil lu ${via}`,
    },
    account:
      p.subscribers === null || outdated
        ? { enabled: false, source: 'manual_entry', followersStart: '', followersEnd: '', reach: '', interactions: '' }
        : {
            enabled: true,
            source: 'api',
            followersStart: '',
            followersEnd: String(p.subscribers),
            reach: '',
            interactions: '',
            importLabel: `abonnés lus ${via}`,
          },
    posts: {
      enabled: items.length > 0,
      source: 'api',
      complete: read.complete,
      items,
      importLabel: `vidéos lues ${via}`,
    },
  };
  return {
    draft,
    summary: {
      platform: 'YouTube',
      name: p.name,
      postsInPeriod: items.length,
      viewers: false,
      complete: read.complete,
      subscribersHidden: p.subscribers === null,
      subscribersOutdated: p.subscribers !== null && outdated,
    },
  };
}

const FACEBOOK_FORMATS = { text: 'text', photo: 'image', video: 'video', carousel: 'carousel', link: 'link' } as const;
const n = (v: number | null) => (v === null ? '' : String(v));

/**
 * Page Facebook lue par la Graph API (ADR-0056) versée dans la saisie : profil (nom, présentation, catégorie, site,
 * photo et couverture), abonnés (seulement si la période va jusqu'à la lecture), publications de la période (date locale
 * de l'espace) avec réactions, commentaires, partages et, pour une Page connectée, les vues uniques de Meta à la place de
 * la portée (retirée de l'API). Source « API » ; une valeur absente reste vide (N/D), jamais 0. Parité Dart.
 */
export function applyFacebookRead(d: AuditDraft, read: FacebookRead, timezone: string): { draft: AuditDraft; summary: SocialImportSummary } {
  const p = read.profile;
  const day = read.fetchedAt.slice(0, 10);
  const how = read.insights ? 'Page connectée' : 'données publiques';
  const via = `par l’API officielle de Facebook le ${day} (Page « ${p.name} »${p.username ? `, @${p.username}` : ''}, ${how})`;
  const blank = emptyDraft({ type: d.type, platform: 'Facebook', periodStart: d.periodStart, periodEnd: d.periodEnd }).profile;
  const outdated = d.periodEnd < addDays(day, -1);
  const items: PostDraft[] = [];
  for (const post of read.posts) {
    const local = zonedFromUtcMs(Date.parse(post.publishedAt), timezone);
    if (local.date < d.periodStart || local.date > d.periodEnd) continue;
    items.push({
      key: `fb-${post.id}`,
      date: local.date,
      time: local.time,
      format: post.format === null ? 'other' : FACEBOOK_FORMATS[post.format],
      caption: post.message,
      reactions: n(post.reactions),
      comments: n(post.comments),
      shares: n(post.shares),
      saves: '',
      // Vues uniques : Page connectée seulement (statistique de la Page).
      reach: read.insights ? n(post.viewers) : '',
    });
  }
  items.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const tri = (v: boolean | null) => (v === null ? 'unknown' : v ? 'yes' : 'no');
  const draft: AuditDraft = {
    ...d,
    platform: 'Facebook',
    accountId: null,
    profile: {
      ...blank,
      enabled: true,
      source: 'api',
      text: {
        ...blank.text,
        name: { value: p.name, absent: false },
        bio: p.about.trim() === '' ? { value: '', absent: true } : { value: p.about.trim(), absent: false },
        ...(p.category ? { category: { value: p.category, absent: false } } : {}),
        ...(p.website ? { links: { value: p.website, absent: false } } : {}),
      },
      flags: { ...blank.flags, coverPresent: tri(p.coverPresent), photoPresent: tri(p.picturePresent) },
      importLabel: `profil lu ${via}`,
    },
    account:
      p.followers === null || outdated
        ? { enabled: false, source: 'manual_entry', followersStart: '', followersEnd: '', reach: '', interactions: '' }
        : {
            enabled: true,
            source: 'api',
            followersStart: '',
            followersEnd: String(p.followers),
            reach: '',
            interactions: '',
            importLabel: `abonnés lus ${via}`,
          },
    posts: {
      enabled: items.length > 0,
      source: 'api',
      complete: read.complete,
      items,
      importLabel: read.insights ? `publications et vues uniques (Meta) lues ${via}` : `publications lues ${via}`,
    },
  };
  return {
    draft,
    summary: {
      platform: 'Facebook',
      name: p.name,
      postsInPeriod: items.length,
      viewers: read.insights && items.some((i) => i.reach !== ''),
      complete: read.complete,
      subscribersHidden: p.followers === null,
      subscribersOutdated: p.followers !== null && outdated,
    },
  };
}
