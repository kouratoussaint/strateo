import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Framework } from '@strateo/score-engine';

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const readJson = <T>(relative: string): T => JSON.parse(readFileSync(join(repoRoot, relative), 'utf8')) as T;
export const framework = readJson<Framework>('frameworks/reference.json');
