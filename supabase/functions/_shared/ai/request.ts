/** Requête d'analyse adressée à la passerelle : validation et minimisation des données (ADR-0006, ADR-0016). */

export const MAX_CRITERIA = 15;
export const MAX_EVIDENCE = 50;
export const MAX_EVIDENCE_TEXT = 2000;
export const EVIDENCE_KINDS = ['bio', 'caption', 'profile', 'comment', 'note'] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export interface AnalysisRequest {
  readonly workspaceId: string;
  readonly platform: string | null;
  readonly sector: string | null;
  readonly criteria: readonly { readonly id: string; readonly label: string }[];
  readonly evidence: readonly { readonly id: string; readonly kind: EvidenceKind; readonly text: string }[];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CRITERION_RE = /^[A-Z]+_\d{3}$/;
const EVIDENCE_ID_RE = /^[A-Za-z0-9_.:-]{1,100}$/;
const PLATFORMS = ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube'];

export type RequestCheck = { readonly ok: true; readonly value: AnalysisRequest } | { readonly ok: false; readonly error: string };

/** Vérifie la forme de la requête ; les textes importés restent des données, jamais des instructions. */
export function parseRequest(body: unknown): RequestCheck {
  const fail = (error: string): RequestCheck => ({ ok: false, error });
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail('objet attendu');
  const b = body as Record<string, unknown>;
  const allowed = ['workspaceId', 'platform', 'sector', 'criteria', 'evidence'];
  for (const k of Object.keys(b)) if (!allowed.includes(k)) return fail(`champ non autorisé : ${k}`);
  if (typeof b.workspaceId !== 'string' || !UUID_RE.test(b.workspaceId)) return fail('workspaceId invalide');
  if (b.platform !== null && !PLATFORMS.includes(b.platform as string)) return fail('plateforme invalide');
  if (b.sector !== null && (typeof b.sector !== 'string' || !/^[a-z_]{1,40}$/.test(b.sector))) return fail('secteur invalide');
  if (!Array.isArray(b.criteria) || b.criteria.length === 0 || b.criteria.length > MAX_CRITERIA) return fail(`1 à ${MAX_CRITERIA} critères`);
  const ids = new Set<string>();
  for (const c of b.criteria as unknown[]) {
    const o = c as Record<string, unknown>;
    if (typeof o?.id !== 'string' || !CRITERION_RE.test(o.id) || ids.has(o.id)) return fail('critère invalide ou en double');
    if (typeof o.label !== 'string' || o.label.length === 0 || o.label.length > 80) return fail('libellé de critère invalide');
    ids.add(o.id);
  }
  if (!Array.isArray(b.evidence) || b.evidence.length === 0 || b.evidence.length > MAX_EVIDENCE) return fail(`1 à ${MAX_EVIDENCE} preuves`);
  const evIds = new Set<string>();
  for (const e of b.evidence as unknown[]) {
    const o = e as Record<string, unknown>;
    if (typeof o?.id !== 'string' || !EVIDENCE_ID_RE.test(o.id) || evIds.has(o.id)) return fail('preuve invalide ou en double');
    if (!(EVIDENCE_KINDS as readonly string[]).includes(o.kind as string)) return fail('nature de preuve invalide');
    if (typeof o.text !== 'string' || o.text.length > 20_000) return fail('texte de preuve invalide');
    evIds.add(o.id);
  }
  return { ok: true, value: b as unknown as AnalysisRequest };
}

const PHONE_RE = /(?<![\p{N}+])(?:(?:\+|00)\d{1,3}(?:[\s.-]?\d){7,12}|\d{2}([\s.-]?)\d{2}\1\d{2}\1\d{2})(?![\p{N}])/gu;
const EMAIL_RE = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu;
const URL_QUERY_RE = /(https?:\/\/[^\s?#]+)[?#][^\s]*/giu;

/**
 * Minimisation avant tout envoi à un fournisseur : numéros et e-mails masqués, paramètres d'URL retirés,
 * texte tronqué. Le nom des personnes n'est pas détectable de façon fiable : limite documentée.
 */
export function minimizeText(text: string): string {
  return text
    .replace(EMAIL_RE, '[e-mail]')
    .replace(PHONE_RE, '[téléphone]')
    .replace(URL_QUERY_RE, '$1')
    .slice(0, MAX_EVIDENCE_TEXT);
}

export function minimizeRequest(r: AnalysisRequest): AnalysisRequest {
  return { ...r, evidence: r.evidence.map((e) => ({ ...e, text: minimizeText(e.text) })) };
}
