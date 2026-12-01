import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const readJson = <T>(relative: string): T => JSON.parse(readFileSync(join(repoRoot, relative), 'utf8')) as T;
