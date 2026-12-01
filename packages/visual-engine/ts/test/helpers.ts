import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const readJson = <T>(relative: string): T => JSON.parse(readFileSync(join(repoRoot, relative), 'utf8')) as T;
export const decode = (b64: string): Uint8Array => new Uint8Array(Buffer.from(b64, 'base64'));

/** Égalité profonde (clés attendues seulement) avec tolérance numérique. Renvoie la première différence. */
export function diff(actual: unknown, expected: unknown, tolerance = 1e-9, path = ''): string | null {
  if (typeof expected === 'number') {
    return typeof actual === 'number' && Math.abs(actual - expected) <= tolerance ? null : `${path}: ${String(actual)} ≠ ${expected}`;
  }
  if (expected === null || typeof expected !== 'object') {
    return actual === expected ? null : `${path}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`;
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return `${path}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`;
    for (let i = 0; i < expected.length; i++) {
      const d = diff(actual[i], expected[i], tolerance, `${path}[${i}]`);
      if (d !== null) return d;
    }
    return null;
  }
  if (actual === null || typeof actual !== 'object') return `${path}: objet attendu`;
  for (const [k, v] of Object.entries(expected)) {
    const d = diff((actual as Record<string, unknown>)[k], v, tolerance, `${path}.${k}`);
    if (d !== null) return d;
  }
  return null;
}
