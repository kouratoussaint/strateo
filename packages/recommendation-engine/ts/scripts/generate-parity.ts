import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCorpus } from './corpus.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const corpus = buildCorpus();
writeFileSync(join(root, 'tests/fixtures/recommendations/parity-corpus.json'), JSON.stringify(corpus) + '\n');
console.log(`✓ ${corpus.rules.length + corpus.random.length} cas écrits dans tests/fixtures/recommendations/parity-corpus.json`);
