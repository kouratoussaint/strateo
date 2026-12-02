import type { AuditData, AuditType, BrandData, ImageData, ObjectivesData, ProfileData, SourceRef, TextRegionData } from '@strateo/audit-engine';
import type { TextRegionDraft } from './text-regions';
import type { PostFormat } from '@strateo/analytics-engine';
import type { EvidenceSource } from '@strateo/score-engine';
import type { Platform } from '../data/social';
import { parseFrenchNumber } from './numbers';
import { offsetMinutesAt, zonedToUtcMs } from './time';

/** Types d'audit proposés à la saisie (V1). La publicité créative arrivera avec la saisie des annonces. */
export const DRAFT_AUDIT_TYPES = ['full', 'profile', 'visual', 'text', 'performance', 'prospect'] as const;

/** Types dont le périmètre comprend la dimension visuelle (visuels publiés, kit de marque). */
export const VISUAL_TYPES: ReadonlySet<DraftAuditType> = new Set(['full', 'visual', 'prospect']);

/** Types dont le périmètre comprend la régularité ou l'engagement : objectifs chiffrés proposés à la saisie. */
export const OBJECTIVE_TYPES: ReadonlySet<DraftAuditType> = new Set(['full', 'performance', 'prospect']);

/** Objectifs chiffrés de la période : publications par semaine, taux d'engagement visés (%). */
export const OBJECTIVE_FIELDS = ['postsPerWeek', 'engagementRateReach', 'engagementRateFollowers'] as const;
export type ObjectiveField = (typeof OBJECTIVE_FIELDS)[number];

/** Types dont le périmètre comprend la bio ou les légendes : textes d'un PDF proposés à la saisie (ADR-0036). */
export const TEXT_TYPES: ReadonlySet<DraftAuditType> = new Set(['full', 'profile', 'text', 'prospect']);
export type DraftAuditType = (typeof DRAFT_AUDIT_TYPES)[number] & AuditType;

export const AUDIT_TYPE_LABELS: Readonly<Record<AuditType, string>> = {
  full: 'Audit complet',
  profile: 'Profil',
  visual: 'Visuel',
  text: 'Textes et légendes',
  performance: 'Performances',
  creative_ad: 'Publicité créative',
  prospect: 'Prospect (données publiques)',
};

/** Présence relevée : oui, non, ou non relevée (N/D). */
export type TriState = 'yes' | 'no' | 'unknown';

/** Champ de texte du profil : valeur, ou absence constatée ; vide et non coché = non relevé. */
export type TextCapture = { readonly value: string; readonly absent: boolean };

export const PROFILE_TEXT_FIELDS = ['name', 'bio', 'category', 'contactText', 'location', 'hours', 'links'] as const;
export type ProfileTextField = (typeof PROFILE_TEXT_FIELDS)[number];
export const PROFILE_FLAGS = [
  'photoPresent',
  'coverPresent',
  'servicesDescribed',
  'catalogPresent',
  'reviewsPresent',
  'faqPresent',
  'conversionPathPresent',
] as const;
export type ProfileFlag = (typeof PROFILE_FLAGS)[number];

export type PostDraft = {
  readonly key: string;
  readonly date: string;
  readonly time: string;
  readonly format: PostFormat;
  readonly caption: string;
  readonly reactions: string;
  readonly comments: string;
  readonly shares: string;
  readonly saves: string;
  readonly reach: string;
};

/** Visuel publié analysé sur l'appareil (ADR-0035) : seules les mesures utiles à l'audit sont gardées. */
export type ImageDraft = {
  readonly key: string;
  readonly name: string;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  /** Part de la palette proche des couleurs de marque (%), null sans couleurs de marque. */
  readonly brandCoverage: number | null;
  readonly darkClipping: number;
  readonly lightClipping: number;
  readonly formats: readonly { readonly platform: string; readonly meetsRecommendedSize: boolean }[];
  /** Zones de texte indiquées et mesurées sur l'appareil (ADR-0043). */
  readonly textRegions?: readonly TextRegionDraft[];
};

export type AuditDraft = {
  readonly type: DraftAuditType;
  readonly platform: Platform | '';
  readonly accountId: string | null;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly keywords: string;
  readonly profile: {
    readonly enabled: boolean;
    /** « api » : lu par l'API officielle du réseau (ADR-0048). */
    readonly source: 'manual_entry' | 'screenshot' | 'api';
    readonly text: Readonly<Record<ProfileTextField, TextCapture>>;
    readonly flags: Readonly<Record<ProfileFlag, TriState>>;
    /** Bio tirée d'un fichier (PDF textuel), reprise dans la provenance ; le fichier n'est pas conservé. */
    readonly importLabel?: string;
  };
  readonly account: {
    readonly enabled: boolean;
    readonly source: 'manual_entry' | 'export' | 'api';
    readonly followersStart: string;
    readonly followersEnd: string;
    readonly reach: string;
    readonly interactions: string;
    /** Export quotidien importé (nom et empreinte), repris dans la provenance ; le fichier n'est pas conservé. */
    readonly importLabel?: string;
  };
  readonly posts: {
    readonly enabled: boolean;
    readonly source: 'manual_entry' | 'export' | 'api';
    /** Toutes les publications de la période sont présentes (sinon : échantillon, ADR-0010). */
    readonly complete: boolean;
    readonly items: readonly PostDraft[];
    /** Fichier importé (nom et empreinte), repris dans la provenance ; le fichier lui-même n'est pas conservé. */
    readonly importLabel?: string;
  };
  readonly images: { readonly enabled: boolean; readonly items: readonly ImageDraft[] };
  /**
   * Objectifs chiffrés déclarés (vide = non renseigné, N/D) ; « none » : aucun objectif chiffré n'est défini (constat,
   * noté par REGULARITY_010), à ne pas confondre avec une absence de saisie.
   */
  readonly objectives: Readonly<Record<ObjectiveField, string>> & { readonly none: boolean };
  /** L'utilisateur atteste que les données proviennent de sources autorisées. */
  readonly attested: boolean;
};

const emptyText = (): Record<ProfileTextField, TextCapture> =>
  Object.fromEntries(PROFILE_TEXT_FIELDS.map((f) => [f, { value: '', absent: false }])) as Record<ProfileTextField, TextCapture>;

export function emptyDraft(params: { type: DraftAuditType; platform: Platform | ''; periodStart: string; periodEnd: string }): AuditDraft {
  return {
    ...params,
    accountId: null,
    keywords: '',
    profile: {
      enabled: true,
      source: 'manual_entry',
      text: emptyText(),
      flags: Object.fromEntries(PROFILE_FLAGS.map((f) => [f, 'unknown'])) as Record<ProfileFlag, TriState>,
    },
    account: { enabled: false, source: 'manual_entry', followersStart: '', followersEnd: '', reach: '', interactions: '' },
    posts: { enabled: false, source: 'manual_entry', complete: false, items: [] },
    images: { enabled: false, items: [] },
    objectives: { postsPerWeek: '', engagementRateReach: '', engagementRateFollowers: '', none: false },
    attested: false,
  };
}

export const emptyPost = (key: string): PostDraft => ({
  key,
  date: '',
  time: '',
  format: 'image',
  caption: '',
  reactions: '',
  comments: '',
  shares: '',
  saves: '',
  reach: '',
});

/**
 * Publications importées puis modifiées à la main : la source devient la saisie (fiabilité de la saisie, plus prudente)
 * et la provenance garde la trace du fichier d'origine (ADR-0026).
 */
export function editedPosts(posts: AuditDraft['posts']): AuditDraft['posts'] {
  if (posts.source === 'manual_entry') return posts;
  return { ...posts, source: 'manual_entry', importLabel: posts.importLabel ? `${posts.importLabel}, puis modifié à la saisie` : undefined };
}

/**
 * Statistiques importées puis modifiées à la main : la source devient la saisie (plus prudente) et la provenance garde
 * la trace du fichier (même règle que les publications, ADR-0026).
 */
export function editedAccount(account: AuditDraft['account']): AuditDraft['account'] {
  if (account.source === 'manual_entry' || account.importLabel === undefined) return account;
  return { ...account, source: 'manual_entry', importLabel: `${account.importLabel}, puis modifié à la saisie` };
}

/** Profil lu par l'API puis modifié à la main : la source devient la saisie, la trace de la lecture est gardée. */
export function editedProfile(profile: AuditDraft['profile']): AuditDraft['profile'] {
  if (profile.source !== 'api') return profile;
  return { ...profile, source: 'manual_entry', importLabel: profile.importLabel ? `${profile.importLabel}, puis modifié à la saisie` : undefined };
}

/** Valeurs établies depuis un export quotidien (les autres restent telles que saisies). */
export type AccountImportValues = { readonly followersStart?: number; readonly followersEnd?: number; readonly interactions?: number };

/**
 * Valeurs d'un export versées dans la saisie. Source « export » seulement si toutes les valeurs renseignées en viennent ;
 * une valeur gardée de la saisie (la portée, par exemple) rend l'ensemble « saisie », plus prudent, avec la trace du fichier.
 */
export function applyAccountImport(d: AuditDraft, values: AccountImportValues, label: string): AuditDraft {
  const text = (v: number | undefined, current: string) => (v === undefined ? current : String(v));
  const next = {
    followersStart: text(values.followersStart, d.account.followersStart),
    followersEnd: text(values.followersEnd, d.account.followersEnd),
    interactions: text(values.interactions, d.account.interactions),
  };
  const kept = (['followersStart', 'followersEnd', 'interactions'] as const).some((f) => values[f] === undefined && next[f].trim() !== '');
  const mixed = kept || d.account.reach.trim() !== '';
  return {
    ...d,
    account: {
      ...d.account,
      ...next,
      enabled: true,
      source: mixed ? 'manual_entry' : 'export',
      importLabel: mixed ? `${label}, complété à la saisie` : label,
    },
  };
}

/** Textes retenus d'un PDF textuel, vérifiés par l'utilisateur (ADR-0036). */
export type PdfTextsChoice = {
  /** Paragraphe(s) retenu(s) comme bio du profil, null si aucun. */
  readonly bio: string | null;
  /** Une publication par paragraphe retenu : légende et date (AAAA-MM-JJ, vide = inconnue). */
  readonly captions: readonly { readonly text: string; readonly date: string }[];
  /** Fichier d'origine pour la provenance : nom et empreinte SHA-256. */
  readonly fileName: string;
  readonly sha256: string;
  /** PDF textuel (défaut), capture lue par reconnaissance de texte (OCR, ADR-0044) ou PDF scanné lu de même (ADR-0047). */
  readonly origin?: 'pdf' | 'ocr' | 'pdf_ocr';
  /** Confiance moyenne de la lecture OCR (0–100). */
  readonly confidence?: number | null;
};

/**
 * Textes d'un PDF versés dans la saisie : bio du profil et légendes (format « Autre », mesures N/D ; date indiquée par
 * l'utilisateur, sans quoi la publication n'est pas analysée). Source « saisie » (texte corrigeable, publication non
 * garantie) ; provenance : nom et empreinte du fichier.
 */
export function applyPdfTexts(d: AuditDraft, choice: PdfTextsChoice, newKey: (index: number) => string): AuditDraft {
  const digest = `empreinte SHA-256 ${choice.sha256.slice(0, 12)}`;
  const ocr = `lu${choice.origin === 'ocr' ? 'e' : ''} sur l’appareil par reconnaissance de texte (OCR${
    choice.confidence == null ? '' : `, confiance moyenne ${Math.round(choice.confidence)} %`
  }), ${digest}`;
  const file =
    choice.origin === 'ocr'
      ? `de la capture « ${choice.fileName} » ${ocr}`
      : choice.origin === 'pdf_ocr'
        ? `du PDF scanné « ${choice.fileName} » ${ocr}`
        : `du PDF « ${choice.fileName} », ${digest}`;
  let next = d;
  if (choice.bio !== null && choice.bio.trim() !== '') {
    next = {
      ...next,
      profile: {
        ...next.profile,
        enabled: true,
        source: 'manual_entry',
        text: { ...next.profile.text, bio: { value: choice.bio.trim(), absent: false } },
        importLabel: `bio tirée ${file}`,
      },
    };
  }
  const captions = choice.captions.map((c) => ({ text: c.text.trim(), date: c.date.trim() })).filter((c) => c.text !== '');
  if (captions.length > 0) {
    const posts = editedPosts(next.posts);
    const label = `légendes tirées ${file}`;
    next = {
      ...next,
      posts: {
        ...posts,
        enabled: true,
        source: 'manual_entry',
        items: [...posts.items, ...captions.map((c, i): PostDraft => ({ ...emptyPost(newKey(i)), format: 'other', caption: c.text, date: c.date }))],
        importLabel: posts.importLabel ? `${posts.importLabel} ; ${label}` : label,
      },
    };
  }
  return next;
}

export type DraftIssue = { readonly field: string; readonly message: string };

const NUMBER_FIELDS = ['reactions', 'comments', 'shares', 'saves', 'reach'] as const;

/** Contrôles avant analyse : période, nombres, dates des publications, attestation. */
export function validateDraft(d: AuditDraft): DraftIssue[] {
  const issues: DraftIssue[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.periodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(d.periodEnd)) {
    issues.push({ field: 'period', message: 'Indiquez le début et la fin de la période analysée.' });
  } else if (d.periodEnd < d.periodStart) {
    issues.push({ field: 'period', message: 'La fin de la période doit suivre son début.' });
  }
  if (d.account.enabled) {
    for (const f of ['followersStart', 'followersEnd', 'reach', 'interactions'] as const) {
      if (Number.isNaN(parseFrenchNumber(d.account[f]))) issues.push({ field: `account.${f}`, message: 'Nombre entier ou décimal positif attendu.' });
    }
  }
  if (d.posts.enabled) {
    d.posts.items.forEach((p, i) => {
      if (p.date !== '' && (p.date < d.periodStart || p.date > d.periodEnd)) {
        issues.push({ field: `posts.${i}.date`, message: `Publication ${i + 1} : la date est hors de la période.` });
      }
      for (const f of NUMBER_FIELDS) {
        if (Number.isNaN(parseFrenchNumber(p[f]))) issues.push({ field: `posts.${i}.${f}`, message: `Publication ${i + 1} : nombre attendu.` });
      }
    });
  }
  const anyData =
    d.profile.enabled || d.account.enabled || (d.posts.enabled && d.posts.items.length > 0) || imagesUsed(d);
  if (!anyData) issues.push({ field: 'data', message: 'Renseignez au moins le profil, le compte, une publication ou un visuel.' });
  if (OBJECTIVE_TYPES.has(d.type) && !d.objectives.none) {
    for (const f of OBJECTIVE_FIELDS) {
      const v = parseFrenchNumber(d.objectives[f]);
      if (v === undefined) continue;
      if (Number.isNaN(v) || v <= 0) issues.push({ field: `objectives.${f}`, message: 'Objectif supérieur à 0 attendu.' });
      else if (f === 'postsPerWeek' && v > 100) issues.push({ field: `objectives.${f}`, message: '100 publications par semaine au plus.' });
    }
  }
  if (!d.attested) issues.push({ field: 'attested', message: 'Confirmez que les données proviennent de sources autorisées.' });
  return issues;
}

/** Une source de données de l'audit : identifiant de preuve (UUID) partagé par le moteur et la base. */
export type DraftSource = {
  readonly evidenceId: string;
  readonly sourceId: string;
  readonly kind: 'manual_entry' | 'import' | 'api';
  readonly evidenceSource: EvidenceSource;
  readonly provenance: string;
  readonly excerpt: string | null;
};

/** Kit de marque de l'espace (ADR-0033) : seules les listes non vides sont transmises (vide = non renseigné, N/D). */
/** Nom : celui saisi dans le kit (null sinon), jamais le nom de l'espace (ADR-0054). */
export type BrandContext = { readonly name: string | null; readonly colors: readonly string[]; readonly fonts: readonly string[] };

export type AuditContext = {
  readonly sector: string | null;
  readonly brand?: BrandContext | null;
  readonly timezone: string;
  /** Générateur d'identifiants (UUID) : injecté pour les tests. */
  readonly newId: () => string;
  readonly nowIso: string;
};

/** Visuels retenus : section activée, au moins un visuel, type d'audit comprenant la dimension visuelle. */
/** Publications saisies sans date : le moteur ne les analyse pas (elles ne peuvent être situées dans la période). */
export const undatedPosts = (d: AuditDraft): number => (d.posts.enabled ? d.posts.items.filter((p) => p.date.trim() === '').length : 0);

const imagesUsed = (d: AuditDraft): boolean => d.images.enabled && d.images.items.length > 0 && VISUAL_TYPES.has(d.type);

const capture = (c: TextCapture): string | null | undefined => (c.absent ? null : c.value.trim() === '' ? undefined : c.value.trim());
const tri = (t: TriState): boolean | undefined => (t === 'unknown' ? undefined : t === 'yes');

function withDefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/**
 * Données du moteur d'audit construites à partir de la saisie : champ vide = non relevé (absent), jamais 0.
 * Chaque bloc renseigné devient une source avec un identifiant de preuve UUID.
 */
export function toAuditData(d: AuditDraft, ctx: AuditContext): { data: AuditData; sources: DraftSource[] } {
  const sources: DraftSource[] = [];
  const platformLabel = d.platform || 'réseau non précisé';
  const date = ctx.nowIso.slice(0, 10);
  const ref = (
    source: EvidenceSource,
    kind: DraftSource['kind'],
    provenance: string,
    excerpt: string | null,
  ): SourceRef => {
    const evidenceId = ctx.newId();
    sources.push({ evidenceId, sourceId: ctx.newId(), kind, evidenceSource: source, provenance, excerpt });
    return { id: evidenceId, source };
  };

  let profile: ProfileData | undefined;
  if (d.profile.enabled) {
    const t = d.profile.text;
    const links = capture(t.links);
    const bio = capture(t.bio);
    profile = withDefined({
      ...ref(
        d.profile.source,
        d.profile.source === 'screenshot' ? 'import' : d.profile.source,
        `Profil ${platformLabel} relevé le ${date} (${d.profile.source === 'screenshot' ? 'capture' : d.profile.source === 'api' ? 'API officielle' : 'saisie'}` +
          (d.profile.importLabel ? ` ; ${d.profile.importLabel})` : ')'),
        bio ? `Bio : ${bio.slice(0, 900)}` : null,
      ),
      name: capture(t.name),
      bio,
      category: capture(t.category),
      contactText: capture(t.contactText),
      location: capture(t.location),
      hours: capture(t.hours),
      links:
        links === undefined
          ? undefined
          : links === null
            ? null
            : links
                .split(/\s+/)
                .map((l) => l.trim())
                .filter(Boolean),
      ...Object.fromEntries(PROFILE_FLAGS.map((f) => [f, tri(d.profile.flags[f])])),
    }) as ProfileData;
  }

  const account = d.account.enabled
    ? withDefined({
        ...ref(
          d.account.source,
          d.account.source === 'export' ? 'import' : d.account.source,
          `Statistiques du compte ${platformLabel}, ${d.periodStart} → ${d.periodEnd} (${
            d.account.source === 'export' ? 'export' : d.account.source === 'api' ? 'API officielle' : 'saisie'
          })` +
            (d.account.importLabel ? ` (${d.account.importLabel})` : ''),
          null,
        ),
        followersStart: parseFrenchNumber(d.account.followersStart),
        followersEnd: parseFrenchNumber(d.account.followersEnd),
        reach: parseFrenchNumber(d.account.reach),
        interactions: parseFrenchNumber(d.account.interactions),
      })
    : undefined;

  const posts =
    d.posts.enabled && d.posts.items.length > 0
      ? {
          ...ref(
            d.posts.source,
            d.posts.source === 'export' ? 'import' : d.posts.source,
            `${d.posts.items.length} publication(s) ${platformLabel}, ${d.posts.complete ? 'liste complète' : 'échantillon'} de la période` +
              (d.posts.importLabel ? ` (${d.posts.importLabel})` : ''),
            null,
          ),
          complete: d.posts.complete,
          items: d.posts.items.map((p) => {
            const metrics = withDefined({
              reactions: parseFrenchNumber(p.reactions),
              comments: parseFrenchNumber(p.comments),
              shares: parseFrenchNumber(p.shares),
              saves: parseFrenchNumber(p.saves),
              reach: parseFrenchNumber(p.reach),
            });
            return withDefined({
              id: p.key,
              publishedAtMs: p.date === '' ? null : zonedToUtcMs(p.date, p.time, ctx.timezone),
              format: p.format,
              caption: p.caption.trim() === '' ? undefined : p.caption.trim(),
              ...(Object.keys(metrics).length > 0 ? { metrics } : {}),
            });
          }),
        }
      : undefined;

  const keywords = d.keywords
    .split(/[,;\n]/)
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 30);
  const startMs = zonedToUtcMs(d.periodStart, '12:00', ctx.timezone) ?? Date.parse(`${d.periodStart}T12:00:00Z`);

  // Visuels publiés : mesures du moteur visuel faites sur l'appareil ; capture d'écran par prudence (fiabilité 0,80).
  const images: ImageData[] | undefined = imagesUsed(d)
    ? d.images.items.map((i) => ({
        ...ref(
          'screenshot',
          'import',
          `Visuel « ${i.name.slice(0, 200)} », ${i.width} × ${i.height} px (SHA-256 ${i.sha256.slice(0, 12)}…)`,
          null,
        ),
        brandCoverage: i.brandCoverage,
        darkClipping: i.darkClipping,
        lightClipping: i.lightClipping,
        formats: i.formats,
      }))
    : undefined;

  // Zones de texte des visuels : indiquées par l'utilisateur, contraste mesuré sur l'appareil (VISUAL_007, ADR-0043).
  const regions: TextRegionData[] = imagesUsed(d)
    ? d.images.items.flatMap((i) =>
        (i.textRegions ?? []).map((r, n) => ({
          ...ref(
            'screenshot',
            'import',
            `Zone de texte ${n + 1} du visuel « ${i.name.slice(0, 200)} » (${r.width} × ${r.height} px à ${r.x}, ${r.y}), contraste mesuré sur l’appareil`,
            null,
          ),
          ratio: r.ratio,
          separable: r.separable,
        })),
      )
    : [];
  const textRegions = regions.length > 0 ? regions : undefined;

  // Kit de marque : nom de marque saisi, couleurs et polices renseignées (une liste vide n'est pas une absence constatée).
  const kit = ctx.brand;
  const brand: BrandData | undefined =
    kit && (kit.name !== null || kit.colors.length > 0 || kit.fonts.length > 0)
      ? withDefined({
          ...ref('manual_entry', 'manual_entry', 'Kit de marque de l’espace', null),
          name: kit.name ?? undefined,
          colors: kit.colors.length > 0 ? [...kit.colors] : undefined,
          fonts: kit.fonts.length > 0 ? [...kit.fonts] : undefined,
        })
      : undefined;

  // Objectifs chiffrés : déclarés à la saisie ; « aucun » est un constat (REGULARITY_010), le vide reste N/D.
  let objectives: ObjectivesData | undefined;
  if (OBJECTIVE_TYPES.has(d.type)) {
    const values = Object.fromEntries(OBJECTIVE_FIELDS.map((f) => [f, parseFrenchNumber(d.objectives[f])])) as Record<
      ObjectiveField,
      number | undefined
    >;
    if (d.objectives.none) {
      objectives = {
        ...ref('manual_entry', 'manual_entry', 'Objectifs déclarés à la saisie : aucun objectif chiffré défini', null),
        postsPerWeek: null,
        engagementRateReach: null,
        engagementRateFollowers: null,
      };
    } else if (OBJECTIVE_FIELDS.some((f) => values[f] !== undefined)) {
      objectives = withDefined({
        ...ref('manual_entry', 'manual_entry', 'Objectifs chiffrés déclarés à la saisie', null),
        postsPerWeek: values.postsPerWeek,
        engagementRateReach: values.engagementRateReach,
        engagementRateFollowers: values.engagementRateFollowers,
      });
    }
  }

  const data: AuditData = withDefined({
    type: d.type,
    platform: d.platform || null,
    sector: ctx.sector,
    period: { start: d.periodStart, end: d.periodEnd },
    utcOffsetMinutes: offsetMinutesAt(ctx.timezone, startMs),
    keywords,
    brand,
    profile,
    account,
    posts,
    images,
    textRegions,
    objectives,
  }) as AuditData;
  return { data, sources };
}
