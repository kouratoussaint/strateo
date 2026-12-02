import type { AuditType } from '@strateo/audit-engine';
import {
  COVERAGE_LEVEL_LABELS_FR,
  SCORE_LEVEL_LABELS_FR,
  coverageLevel,
  formatReliabilityFr,
  formatScoreFr,
  scoreLevel,
} from '@strateo/score-engine';
import { AUDIT_TYPE_LABELS } from '../audit/draft';
import { DIMENSION_LABELS, criterionDimension, criterionLabel } from '../audit/framework';
import { BASIS_LABELS, EFFORT_LABELS, EVIDENCE_SOURCE_LABELS, PRIORITY_LABELS, formatFcfa } from '../audit/labels';
import type { AuditDetail, StoredCriterion } from '../data/audits';
import { planProgress, type ActionPlan, type TaskStatus } from '../data/plans';

/** Niveau de mise en avant d'une étiquette (couleur dans le PDF, jamais seule porteuse de sens). */
export type Tone = 'danger' | 'warning' | 'info' | 'neutral' | 'success';

export type Block =
  | { readonly kind: 'paragraph'; readonly text: string; readonly tone?: 'body' | 'muted' | 'strong' }
  | { readonly kind: 'facts'; readonly rows: readonly (readonly [string, string])[] }
  | { readonly kind: 'subheading'; readonly text: string }
  | {
      readonly kind: 'table';
      readonly columns: readonly string[];
      /** Parts de la largeur utile (somme = 1). */
      readonly widths: readonly number[];
      readonly rows: readonly (readonly string[])[];
    }
  | { readonly kind: 'item'; readonly tag: { readonly text: string; readonly tone: Tone } | null; readonly title: string; readonly lines: readonly string[] };

export type ReportSection = { readonly heading: string; readonly blocks: readonly Block[] };

export type ReportModel = {
  readonly fileName: string;
  readonly title: string;
  readonly subtitle: string;
  readonly meta: readonly (readonly [string, string])[];
  readonly sections: readonly ReportSection[];
  readonly footer: string;
};

export type ReportInput = {
  readonly audit: AuditDetail;
  readonly plan: ActionPlan | null;
  readonly workspaceName: string;
  readonly preparedBy: string | null;
  readonly generatedAt: Date;
  /** Fuseau de l'espace, pour la date de génération. */
  readonly timezone: string;
};

const PRIORITY_TONE: Readonly<Record<string, Tone>> = { very_high: 'danger', high: 'warning', medium: 'info', low: 'neutral' };
export const TASK_STATUS_LABELS: Readonly<Record<TaskStatus, string>> = {
  todo: 'À faire',
  in_progress: 'En cours',
  done: 'Terminée',
  cancelled: 'Abandonnée',
};
const TASK_TONE: Readonly<Record<TaskStatus, Tone>> = { todo: 'neutral', in_progress: 'info', done: 'success', cancelled: 'neutral' };

const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
const fmtDate = (iso: string) => dateFmt.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

function fmtDateTime(d: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone }).format(d);
  } catch {
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(d) + ' (UTC)';
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

/** Nom de fichier sûr : lettres ASCII, chiffres et tirets. */
export function reportFileName(workspaceName: string, periodEnd: string): string {
  const slug = workspaceName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `strateo-rapport-${slug || 'espace'}-${periodEnd.slice(0, 10)}.pdf`;
}

function criterionResult(c: StoredCriterion): string {
  if (c.status === 'evaluated') return c.score === null ? 'N/D' : `${formatScoreFr(c.score)} / 100`;
  if (c.status === 'unavailable') return 'N/D';
  return 'Non applicable';
}

/**
 * Contenu du rapport PDF d'un audit : uniquement des données enregistrées (aucune statistique inventée,
 * N/D jamais remplacé par 0), avec la méthode et les limites. Mise en page indépendante (Web : pdf-lib).
 */
export function buildReport(input: ReportInput): ReportModel {
  const { audit: a, plan } = input;
  const typeLabel = AUDIT_TYPE_LABELS[a.type as AuditType] ?? a.type;
  const generated = fmtDateTime(input.generatedAt, input.timezone);

  const meta: (readonly [string, string])[] = [
    ['Espace', input.workspaceName],
    ['Réseau', a.platform ?? 'Non précisé'],
    ['Période analysée', `du ${fmtDate(a.periodStart)} au ${fmtDate(a.periodEnd)}`],
  ];
  if (a.completedAt) meta.push(['Audit réalisé le', fmtDate(a.completedAt)]);
  if (input.preparedBy) meta.push(['Préparé par', input.preparedBy]);
  meta.push(['Rapport généré le', generated]);

  // Synthèse : valeurs enregistrées, formatées à l'affichage seulement.
  const inScope = a.criteria.filter((c) => c.status !== 'not_applicable');
  const evaluated = inScope.filter((c) => c.status === 'evaluated').length;
  const summary: Block[] = [];
  const published = a.globalScore !== null && (a.scoreStatus === 'published' || a.scoreStatus === 'partial');
  if (published && a.globalScore !== null) {
    summary.push({ kind: 'paragraph', tone: 'strong', text: `Stratéo Score : ${formatScoreFr(a.globalScore)} / 100 — ${SCORE_LEVEL_LABELS_FR[scoreLevel(a.globalScore)]}` });
    if (a.scoreStatus === 'partial') summary.push({ kind: 'paragraph', tone: 'muted', text: 'Score partiel : moins de 80 % des critères du périmètre ont pu être évalués.' });
  } else {
    summary.push({ kind: 'paragraph', tone: 'strong', text: 'Stratéo Score : N/D' });
    summary.push({
      kind: 'paragraph',
      tone: 'muted',
      text:
        a.scoreStatus === 'unavailable'
          ? 'Aucun critère applicable n’a pu être évalué pour cet audit.'
          : 'Données insuffisantes pour publier un score : moins de 40 % des critères ont pu être évalués.',
    });
  }
  summary.push({
    kind: 'facts',
    rows: [
      ['Couverture', a.coverage === null ? 'N/D' : `${formatScoreFr(a.coverage, 'coverage')} % · ${COVERAGE_LEVEL_LABELS_FR[coverageLevel(a.coverage)]}`],
      ['Fiabilité indicative', formatReliabilityFr(a.reliability)],
      ['Critères évalués', `${evaluated} sur ${inScope.length} dans le périmètre de l’audit`],
      ['Recommandations', String(a.recommendations.length)],
    ],
  });
  const dims = a.dimensions.filter((d) => !d.excluded);
  if (dims.length > 0) {
    summary.push({
      kind: 'table',
      columns: ['Dimension', 'Score', 'Couverture'],
      widths: [0.56, 0.22, 0.22],
      rows: dims.map((d) => [
        DIMENSION_LABELS[d.dimensionId] ?? d.dimensionId,
        d.score === null ? 'N/D' : `${formatScoreFr(d.score)} / 100`,
        d.coverage === null ? 'N/D' : `${formatScoreFr(d.coverage, 'coverage')} %`,
      ]),
    });
  }

  const recommendations: Block[] =
    a.recommendations.length === 0
      ? [{ kind: 'paragraph', tone: 'muted', text: 'Aucune recommandation ne peut être justifiée par les données de cet audit.' }]
      : a.recommendations.map((r) => ({
          kind: 'item',
          tag: r.priorityLevel ? { text: PRIORITY_LABELS[r.priorityLevel], tone: PRIORITY_TONE[r.priorityLevel] ?? 'neutral' } : null,
          title: r.observation,
          lines: [
            `Action : ${r.action}`,
            [
              r.effort ? EFFORT_LABELS[r.effort] : null,
              formatFcfa(r.costFcfa),
              r.kpi ? `Indicateur de suivi : ${r.kpi}` : null,
              r.basis ? `Fondé sur : ${BASIS_LABELS[r.basis] ?? r.basis}` : null,
              r.criterionId ? `Critère : ${criterionLabel(r.criterionId)}` : null,
            ]
              .filter(Boolean)
              .join(' · '),
            ...(r.status === 'accepted' ? ['Retenue dans le plan d’action'] : []),
          ],
        }));

  let planBlocks: Block[];
  if (!plan || plan.tasks.length === 0) {
    planBlocks = [{ kind: 'paragraph', tone: 'muted', text: 'Aucun plan d’action n’a encore été créé pour cet audit.' }];
  } else {
    const { done, total } = planProgress(plan.tasks);
    planBlocks = [
      { kind: 'paragraph', tone: 'strong', text: `${plan.title} : ${plural(done, 'tâche')} ${done > 1 ? 'terminées' : 'terminée'} sur ${total}` },
      ...plan.tasks.map(
        (t): Block => ({
          kind: 'item',
          tag: { text: TASK_STATUS_LABELS[t.status], tone: TASK_TONE[t.status] },
          title: t.title,
          lines: [
            ...(t.description ? [t.description] : []),
            [t.dueAt ? `Échéance : ${fmtDate(t.dueAt)}` : null, t.priorityLevel ? PRIORITY_LABELS[t.priorityLevel] : null].filter(Boolean).join(' · '),
          ].filter((l) => l !== ''),
        }),
      ),
    ];
  }

  const groups = new Map<string, StoredCriterion[]>();
  for (const c of inScope) {
    const d = criterionDimension(c.criterionId) ?? 'autre';
    groups.set(d, [...(groups.get(d) ?? []), c]);
  }
  const criteria: Block[] = [
    { kind: 'paragraph', tone: 'muted', text: 'N/D : donnée non disponible, jamais comptée comme 0. Les critères hors du périmètre de cet audit ne sont pas listés.' },
  ];
  for (const [dim, list] of groups) {
    criteria.push({ kind: 'subheading', text: DIMENSION_LABELS[dim] ?? 'Autres critères' });
    criteria.push({
      kind: 'table',
      columns: ['Critère', 'Résultat', 'Justification'],
      widths: [0.38, 0.17, 0.45],
      rows: list.map((c) => [criterionLabel(c.criterionId), criterionResult(c), c.justification ?? '—']),
    });
  }

  const sources: Block[] = [];
  const seen = new Set<string>();
  for (const e of a.evidence) {
    const line = `${e.provenance} (${EVIDENCE_SOURCE_LABELS[e.source] ?? e.source})`;
    if (!seen.has(line)) {
      seen.add(line);
      sources.push({ kind: 'paragraph', text: `• ${line}` });
    }
  }
  if (sources.length === 0) sources.push({ kind: 'paragraph', tone: 'muted', text: 'Aucune source enregistrée.' });
  sources.push(
    {
      kind: 'paragraph',
      text:
        `Méthode : analyse déterministe Stratéo Core (référentiel ${a.frameworkVersion}, moteur ${a.engineVersion ?? 'non précisé'}), ` +
        'sans intelligence artificielle. Les résultats dépendent uniquement des données fournies pour cet audit.',
    },
    {
      kind: 'paragraph',
      text:
        'Limites : le score ne mesure que les critères observables avec ces données ; il ne juge ni l’apparence ni la personnalité des personnes. ' +
        'Les recommandations sont des pistes d’amélioration : elles ne garantissent ni ventes ni résultats.',
    },
  );

  return {
    fileName: reportFileName(input.workspaceName, a.periodEnd),
    title: `Rapport d’audit — ${typeLabel}`,
    subtitle: input.workspaceName,
    meta,
    sections: [
      { heading: 'Synthèse', blocks: summary },
      { heading: `Recommandations (${a.recommendations.length})`, blocks: recommendations },
      { heading: 'Plan d’action', blocks: planBlocks },
      { heading: 'Critères analysés', blocks: criteria },
      { heading: 'Sources, méthode et limites', blocks: sources },
    ],
    footer: `Stratéo · ${input.workspaceName} · généré le ${generated}`,
  };
}
