import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Framework } from '../src/index.ts';
import { buildCorpus } from './corpus.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const framework = JSON.parse(readFileSync(join(root, 'frameworks/reference.json'), 'utf8')) as Framework;
const corpus = buildCorpus(framework);
const target = join(root, 'tests/fixtures/score/parity-corpus.json');
writeFileSync(target, JSON.stringify(corpus) + '\n');
console.log(`✓ ${corpus.cases.length} cas écrits dans tests/fixtures/score/parity-corpus.json`);
