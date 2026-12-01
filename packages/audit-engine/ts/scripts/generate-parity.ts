import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCorpus } from './corpus.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const corpus = buildCorpus();
writeFileSync(join(root, 'tests/fixtures/audit/parity-corpus.json'), JSON.stringify(corpus) + '\n');
console.log(`✓ ${corpus.cases.length} cas écrits dans tests/fixtures/audit/parity-corpus.json`);
