#!/usr/bin/env node
// Valide les référentiels (schémas JSON + règles sémantiques). Sortie non nulle en cas d'erreur.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const errors = [];
const fail = (msg) => errors.push(msg);
const EPS = 1e-9;

const ajv = new Ajv2020({ allErrors: true, strict: true });
const checks = [
  ['frameworks/reference.json', 'frameworks/schemas/reference.schema.json'],
  ['frameworks/sectors.json', 'frameworks/schemas/sectors.schema.json'],
  ['frameworks/rules.seed.json', 'frameworks/schemas/rules.seed.schema.json'],
  ['frameworks/editorial-lexicon.json', 'frameworks/schemas/editorial-lexicon.schema.json'],
  ['frameworks/visual-formats.json', 'frameworks/schemas/visual-formats.schema.json'],
];
const data = {};
for (const [file, schemaFile] of checks) {
  data[file] = read(file);
  const validate = ajv.compile(read(schemaFile));
  if (!validate(data[file])) {
    for (const e of validate.errors) fail(`${file} ${e.instancePath || '/'} ${e.message}`);
  }
}

const ref = data['frameworks/reference.json'];
const dimIds = ref.dimensions.map((d) => d.id);
const criterionIds = new Set();

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
if (Math.abs(sum(ref.dimensions.map((d) => d.weight)) - 100) > EPS) fail('reference: la somme des poids des dimensions doit valoir 100');
if (new Set(dimIds).size !== dimIds.length) fail('reference: identifiants de dimension en double');

for (const d of ref.dimensions) {
  const s = sum(d.criteria.map((c) => c.weight));
  if (Math.abs(s - 100) > EPS) fail(`reference: dimension ${d.id}, somme des poids des critères = ${s} (attendu 100)`);
  const prefix = d.id.toUpperCase() + '_';
  for (const c of d.criteria) {
    if (criterionIds.has(c.id)) fail(`reference: critère en double ${c.id}`);
    criterionIds.add(c.id);
    if (!c.id.startsWith(prefix)) fail(`reference: ${c.id} n'appartient pas au préfixe ${prefix}`);
  }
}
if (criterionIds.size !== 80) fail(`reference: ${criterionIds.size} critères (attendu 80)`);
if (ref.dimensions.length !== 8) fail(`reference: ${ref.dimensions.length} dimensions (attendu 8)`);

for (const [platform, weights] of Object.entries(ref.platform_weights)) {
  const keys = Object.keys(weights).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...dimIds].sort())) fail(`reference: ${platform} ne couvre pas exactement les 8 dimensions`);
  if (Math.abs(sum(Object.values(weights)) - 100) > EPS) fail(`reference: ${platform}, somme des poids ≠ 100`);
}

const rules = data['frameworks/rules.seed.json'];
const ruleIds = new Set();
for (const r of rules) {
  if (ruleIds.has(r.id)) fail(`rules: identifiant en double ${r.id}`);
  ruleIds.add(r.id);
  if (!criterionIds.has(r.criterion_id)) fail(`rules: ${r.id} référence un critère inconnu ${r.criterion_id}`);
}

// Lexique éditorial : expressions déjà normalisées (minuscules, sans accents) et uniques dans tout le lexique.
const lexicon = data['frameworks/editorial-lexicon.json'];
const foldText = (t) => [...t.toLowerCase()].map((ch) => lexicon.fold[ch] ?? ch).join('');
const lexiconLists = { ...Object.fromEntries(Object.entries(lexicon.cta).map(([k, v]) => [`cta.${k}`, v])) };
for (const k of ['promotion', 'trust', 'payment_delivery', 'opening_hours', 'location']) lexiconLists[k] = lexicon[k];
const seenCta = new Map();
let phraseCount = 0;
for (const [list, phrases] of Object.entries(lexiconLists)) {
  for (const phrase of phrases) {
    phraseCount++;
    if (foldText(phrase) !== phrase) fail(`lexique: « ${phrase} » (${list}) n'est pas normalisé`);
    if (list.startsWith('cta.')) {
      if (seenCta.has(phrase)) fail(`lexique: « ${phrase} » présent dans ${seenCta.get(phrase)} et ${list}`);
      seenCta.set(phrase, list);
    }
  }
}

const formats = data['frameworks/visual-formats.json'].formats;
const formatIds = formats.map((f) => f.id);
if (new Set(formatIds).size !== formatIds.length) fail('formats: identifiants en double');

if (errors.length) {
  console.error(`✗ Référentiels invalides (${errors.length} erreur(s)) :`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`✓ Référentiels valides : ${ref.dimensions.length} dimensions, ${criterionIds.size} critères, ${Object.keys(ref.platform_weights).length} plateformes, ${rules.length} règles, ${Object.keys(data['frameworks/sectors.json']).length} secteurs (version ${ref.version}), lexique éditorial ${lexicon.version} (${phraseCount} expressions), ${formats.length} formats d'image.`);
