import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUDIT_STATUSES, canTransition, isTerminal, nextStage, PIPELINE_STAGES, progress } from '../src/index.ts';
import { repoRoot } from './helpers.ts';

describe('pipeline d’audit', () => {
  it('transitions identiques à la fonction SQL private.audit_transition_allowed', () => {
    const sql = readFileSync(join(repoRoot, 'supabase/migrations/20261201180400_audits.sql'), 'utf8');
    const body = sql.slice(sql.indexOf('audit_transition_allowed'), sql.indexOf('$$;', sql.indexOf('audit_transition_allowed')));
    const pairs = new Set([...body.matchAll(/\('(\w+)', '(\w+)'\)/g)].map((m) => `${m[1]}>${m[2]}`));
    expect(pairs.size).toBeGreaterThan(20);
    for (const from of AUDIT_STATUSES) {
      for (const to of AUDIT_STATUSES) {
        expect(canTransition(from, to), `${from} → ${to}`).toBe(from === to || pairs.has(`${from}>${to}`));
      }
    }
  });
  it('parcours nominal et progression réelle', () => {
    expect(nextStage('queued')).toBe('validating');
    expect(nextStage('generating')).toBeNull();
    expect(nextStage('draft')).toBeNull();
    expect(progress('draft')).toBe(0);
    expect(progress('queued')).toBe(0);
    expect(progress('scoring')).toBeCloseTo(4 / 6, 12);
    expect(progress('completed')).toBe(1);
    expect(progress('failed')).toBeNull();
    expect(PIPELINE_STAGES).toHaveLength(6);
    expect(['completed', 'partial', 'failed', 'cancelled'].every((s) => isTerminal(s as never))).toBe(true);
    expect(isTerminal('analyzing')).toBe(false);
  });
});
