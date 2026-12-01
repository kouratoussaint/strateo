import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const readJson = <T>(relative: string): T => JSON.parse(readFileSync(join(repoRoot, relative), 'utf8')) as T;

/** Égalité profonde avec tolérance 1e-9 sur les nombres (ADR-0007). Renvoie le chemin de la première différence. */
export function diff(actual: unknown, expected: unknown, path = ''): string | null {
  if (typeof expected === 'number') {
    return typeof actual === 'number' && Math.abs(actual - expected) < 1e-9 ? null : `${path}: ${String(actual)} ≠ ${expected}`;
  }
  if (expected === null || typeof expected !== 'object') {
    return actual === expected ? null : `${path}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`;
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return `${path}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`;
    for (let i = 0; i < expected.length; i++) {
      const d = diff(actual[i], expected[i], `${path}[${i}]`);
      if (d !== null) return d;
    }
    return null;
  }
  if (actual === null || typeof actual !== 'object') return `${path}: objet attendu`;
  for (const [k, v] of Object.entries(expected)) {
    const d = diff((actual as Record<string, unknown>)[k], v, `${path}.${k}`);
    if (d !== null) return d;
  }
  return null;
}

/** Texte de fixture : chaîne, ou { repeat, times } pour les textes volumineux. */
export const textOf = (t: string | { repeat: string; times: number }): string => (typeof t === 'string' ? t : t.repeat.repeat(t.times));
