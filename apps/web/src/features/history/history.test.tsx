import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { compare, earlierAudits, INCOMPLETE, toSnapshot, type Comparison } from '../../audit/compare';
import type { AuditDetail, AuditSummary } from '../../data/audits';
import { axeViolations } from '../../test/axe';
import { fakeServices, onboard } from '../../test/fakes';
import { location, renderApp } from '../../test/render-app';

type Crit = {
  criterion_id: string;
  status: 'evaluated' | 'unavailable' | 'not_applicable';
  score: number | null;
  method?: string;
  evidence_ids: string[];
};
/** Comme les audits enregistrés : chaque critère évalué porte une preuve (saisie manuelle). */
const crit = (id: string, score: number | null, status: Crit['status'] = score === null ? 'unavailable' : 'evaluated'): Crit => ({
  criterion_id: id,
  status,
  score,
  method: 'algorithmic',
  evidence_ids: status === 'evaluated' ? ['ev-1'] : [],
});
const EVIDENCE = [{ id: 'ev-1', source_id: 'src-1', evidence_source: 'manual_entry', confidence: null, excerpt: null }];
const SOURCES = [{ id: 'src-1', provenance: 'Profil relevé (saisie)' }];

const NOV = [crit('PROFILE_001', 80), crit('PROFILE_002', 50), crit('PROFILE_003', null), crit('CONTENT_001', 60)];
const DEC = [crit('PROFILE_001', 90), crit('PROFILE_002', 50), crit('PROFILE_003', 70), crit('CONTENT_001', 40)];

const detail = (criteria: Crit[], extra: Partial<AuditDetail> = {}): AuditDetail => ({
  id: 'x',
  workspaceId: 'w',
  type: 'profile',
  platform: 'Instagram',
  periodStart: '2026-11-01',
  periodEnd: '2026-11-30',
  status: 'completed',
  completedAt: '2026-12-01T10:00:00Z',
  scoreStatus: 'published',
  globalScore: 60,
  coverage: 60,
  frameworkVersion: '1.0.0-draft',
  scoreLevel: null,
  coverageLevel: null,
  reliability: null,
  weightsSource: null,
  engineVersion: null,
  dimensions: [],
  criteria: criteria.map((c) => ({
    criterionId: c.criterion_id,
    status: c.status,
    score: c.score,
    method: c.method ?? 'algorithmic',
    justification: null,
    evidenceIds: c.evidence_ids,
  })),
  recommendations: [],
  evidence: [{ id: 'ev-1', source: 'manual_entry', provenance: 'Profil relevé (saisie)', excerpt: null, confidence: null }],
  ...extra,
});

describe('comparaison d’audits (moteur)', () => {
  it('critères communs seulement, écarts triés, N/D jamais compté comme 0', () => {
    const r = compare(detail(NOV), detail(DEC, { periodStart: '2026-12-01', periodEnd: '2026-12-30' }));
    if (r === INCOMPLETE) throw new Error('comparaison attendue');
    expect(r.comparable).toBe(true);
    expect(r.commonCriteria).toEqual(['PROFILE_001', 'PROFILE_002', 'CONTENT_001']);
    expect(r.recomputedOnIntersection).toBe(true);
    expect(r.changes.map((c) => [c.criterionId, c.change])).toEqual([
      ['CONTENT_001', -20],
      ['PROFILE_001', 10],
      ['PROFILE_002', 0],
    ]);
  });

  it('non comparables : réseau, durée, référentiel, méthode ; données incomplètes signalées', () => {
    const issues = (r: Comparison | typeof INCOMPLETE) => (r === INCOMPLETE ? [INCOMPLETE] : r.issues);
    expect(issues(compare(detail(NOV), detail(DEC, { platform: 'Facebook' })))).toContain('PLATFORM_MISMATCH');
    expect(issues(compare(detail(NOV), detail(DEC, { periodStart: '2026-12-01', periodEnd: '2026-12-07' })))).toContain('PERIOD_DURATION_MISMATCH');
    expect(issues(compare(detail(NOV), detail(DEC, { frameworkVersion: '2.0.0' })))).toContain('FRAMEWORK_VERSION_MISMATCH');
    const ai = detail(DEC);
    expect(issues(compare(detail(NOV), { ...ai, criteria: ai.criteria.map((c) => ({ ...c, method: 'ai' })) }))).toContain('MODE_MISMATCH');
    expect(issues(compare(detail([crit('PROFILE_001', null)]), detail(DEC)))).toEqual(['NO_COMMON_CRITERIA']);
    expect(compare(detail(NOV), detail(DEC, { evidence: [] }))).toBe(INCOMPLETE);
  });

  it('instantané : N/D et non applicable transmis sans score', () => {
    const s = toSnapshot(detail([crit('PROFILE_001', null), crit('PROFILE_002', null, 'not_applicable')]));
    expect(s.inputs).toEqual([
      { criterionId: 'PROFILE_001', status: 'unavailable', score: null, evidence: [] },
      { criterionId: 'PROFILE_002', status: 'not_applicable', score: null, evidence: [] },
    ]);
    const withEvidence = toSnapshot(detail([crit('PROFILE_001', 80)]));
    expect(withEvidence.inputs[0]?.evidence).toEqual([{ id: 'ev-1', source: 'manual_entry', confidence: null }]);
    expect(s.mode).toBe('core');
  });

  it('audits antérieurs : terminés, plus récents d’abord, jamais l’audit lui-même', () => {
    const s = (id: string, end: string, status: AuditSummary['status'] = 'completed', completedAt = '2026-12-01T00:00:00Z'): AuditSummary => ({
      id,
      workspaceId: 'w',
      type: 'profile',
      platform: 'Instagram',
      periodStart: '2026-01-01',
      periodEnd: end,
      status,
      completedAt,
      scoreStatus: null,
      globalScore: null,
      coverage: null,
    });
    const cur = s('cur', '2026-11-30');
    const list = [s('a', '2026-09-30'), cur, s('b', '2026-10-31'), s('c', '2026-12-31'), s('d', '2026-10-15', 'draft'), s('e', '2026-11-30', 'completed', '2026-11-30T00:00:00Z')];
    expect(earlierAudits(list, cur).map((x) => x.id)).toEqual(['e', 'b', 'a']);
  });
});

function setup() {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, 'business', { name: 'Maison Lysa' });
  ctx.auth.signInAs(account);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  const base = { platform: 'Instagram', evidence: EVIDENCE, sources: SOURCES, score: { status: 'published', global_score: 60, coverage: 60, weights_source: 'platform', engine_version: 'test' } };
  ctx.audits.seed('oct', ws.id, [], { ...base, period_start: '2026-10-01', period_end: '2026-10-31', completed_at: '2026-11-01T10:00:00Z', criteria: NOV });
  ctx.audits.seed('nov-fb', ws.id, [], { ...base, platform: 'Facebook', period_start: '2026-11-01', period_end: '2026-11-30', completed_at: '2026-12-01T09:00:00Z', criteria: NOV });
  ctx.audits.seed('nov', ws.id, [{ criterion_id: 'PROFILE_001', observation: 'Bio', action: 'Agir', priority: 1, priority_level: 'high' }], {
    ...base,
    period_start: '2026-11-01',
    period_end: '2026-11-30',
    completed_at: '2026-12-01T10:00:00Z',
    criteria: DEC,
  });
  return { ...ctx, ws };
}

const evolution = async () => {
  const h = await screen.findByRole('heading', { level: 2, name: 'Évolution' });
  const card = h.parentElement;
  if (!card) throw new Error('carte absente');
  return card;
};

describe('historique depuis la page d’audit', () => {
  it('compare avec l’audit antérieur le plus récent, signale les audits non comparables', async () => {
    const { services } = setup();
    const { container } = renderApp('/audits/nov', services);
    const card = await evolution();
    const select = await within(card).findByLabelText(/^Audit comparé/);
    expect(within(select).getAllByRole('option')).toHaveLength(2);
    expect((select as HTMLSelectElement).value).toBe('nov-fb');
    expect(await within(card).findByText('Ces audits ne sont pas comparables')).toBeInTheDocument();
    expect(within(card).getByText('Les deux audits ne portent pas sur le même réseau.')).toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'oct' } });
    expect(await within(card).findByText(/Comparaison sur 3 critères/)).toHaveTextContent('Comparaison sur 3 critères évalués dans les deux audits.');
    expect(within(card).getByText('Scores recalculés sur les critères communs')).toBeInTheDocument();
    const rows = within(card).getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(within(rows[1] as HTMLElement).getByText('-20 points')).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText('+10 points')).toBeInTheDocument();
    expect(within(rows[3] as HTMLElement).getByText('inchangé')).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('premier audit : aucune comparaison proposée', async () => {
    const { services } = setup();
    renderApp('/audits/oct', services);
    const card = await evolution();
    expect(await within(card).findByText(/Aucun audit antérieur dans cet espace/)).toBeInTheDocument();
  });

  it('suppression confirmée : audit et plan supprimés, retour à l’espace ; annulation possible', async () => {
    const { services, audits, plans, ws } = setup();
    await plans.create({
      id: 'plan-1',
      workspaceId: ws.id,
      auditId: 'nov',
      title: 'Plan',
      horizonDays: 30,
      tasks: [{ id: 't1', recommendationId: null, title: 'Tâche', description: null, priorityLevel: 'low', dueAt: null }],
    });
    const { container } = renderApp('/audits/nov', services);
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer l’audit' }));
    const group = screen.getByRole('group', { name: 'Confirmer la suppression de l’audit' });
    await waitFor(() => expect(group).toHaveFocus());
    expect(await axeViolations(container)).toEqual([]);
    fireEvent.click(within(group).getByRole('button', { name: 'Annuler' }));
    expect(audits.removeCalls).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer l’audit' }));
    audits.failRemoveNext = 'network';
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement' }));
    expect(await screen.findByText('Suppression impossible')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement' }));
    await waitFor(() => expect(location.current).toBe(`/espaces/${ws.id}`));
    expect(audits.saved.has('nov')).toBe(false);
    expect(plans.plans.size).toBe(0);
    expect(audits.saved.has('oct')).toBe(true);
  });

  it('espace archivé : pas de suppression', async () => {
    const { services, workspaces, ws } = setup();
    const row = workspaces.rows.find((w) => w.id === ws.id);
    if (row) row.archived = true;
    renderApp('/audits/nov', services);
    await evolution();
    await screen.findByText(/Choisissez|Aucun plan/);
    expect(screen.queryByRole('button', { name: 'Supprimer l’audit' })).not.toBeInTheDocument();
  });
});
