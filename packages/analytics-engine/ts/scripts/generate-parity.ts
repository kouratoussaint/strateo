import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCorpus } from './corpus.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const corpus = buildCorpus();
writeFileSync(join(root, 'tests/fixtures/analytics/parity-corpus.json'), JSON.stringify(corpus) + '\n');
console.log(`✓ ${corpus.posts.length + corpus.account.length + corpus.growth.length} cas écrits dans tests/fixtures/analytics/parity-corpus.json`);
