import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Metric } from '../src/index.ts';

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const readJson = <T>(relative: string): T => JSON.parse(readFileSync(join(repoRoot, relative), 'utf8')) as T;

/** Valeur attendue : nombre, ou { reason } pour une valeur N/D. */
export type Expected = number | { reason: string };

export function matches(metric: Metric | undefined, expected: Expected): boolean {
  if (metric === undefined) return false;
  if (typeof expected === 'number') {
    return metric.reason === null && metric.value !== null && Math.abs(metric.value - expected) < 1e-9;
  }
  return metric.value === null && metric.reason === expected.reason;
}
