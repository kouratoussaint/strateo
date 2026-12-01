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
  ['frameworks/fact-catalog.json', 'frameworks/schemas/fact-catalog.schema.json'],
  ['frameworks/recommendation-rules.json', 'frameworks/schemas/recommendation-rules.schema.json'],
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

// Catalogue des faits et règles structurées.
const facts = new Map(data['frameworks/fact-catalog.json'].facts.map((f) => [f.key, f]));
if (facts.size !== data['frameworks/fact-catalog.json'].facts.length) fail('faits: clés en double');
for (const f of facts.values()) for (const c of f.criteria) if (!criterionIds.has(c)) fail(`faits: ${f.key} référence un critère inconnu ${c}`);
const sectorIds = new Set(Object.keys(data['frameworks/sectors.json']));
const structured = data['frameworks/recommendation-rules.json'];
if (structured.framework_version !== ref.version) fail(`règles: framework_version ${structured.framework_version} ≠ ${ref.version}`);
const NUMERIC_OPS = new Set(['lt', 'lte', 'gt', 'gte', 'eq', 'neq']);
function checkCondition(rule, c) {
  if ('all' in c) return c.all.forEach((x) => checkCondition(rule, x));
  if ('any' in c) return c.any.forEach((x) => checkCondition(rule, x));
  if ('not' in c) return checkCondition(rule, c.not);
  if ('criterion' in c) {
    if (!criterionIds.has(c.criterion)) fail(`règles: ${rule.id} critère inconnu ${c.criterion}`);
    return;
  }
  const f = facts.get(c.fact);
  if (f === undefined) return fail(`règles: ${rule.id} fait inconnu ${c.fact}`);
  const boolOp = c.op === 'is_true' || c.op === 'is_false';
  if (NUMERIC_OPS.has(c.op) && (f.type !== 'number' || typeof c.value !== 'number')) fail(`règles: ${rule.id} ${c.fact} ${c.op} exige un fait numérique et une valeur`);
  if (boolOp && f.type !== 'boolean') fail(`règles: ${rule.id} ${c.fact} ${c.op} exige un fait booléen`);
  if (!NUMERIC_OPS.has(c.op) && 'value' in c) fail(`règles: ${rule.id} ${c.fact} ${c.op} n'accepte pas de valeur`);
}
const structuredIds = structured.rules.map((r) => r.id);
structured.rules.forEach((r, i) => {
  const expected = `REC_${String(i + 1).padStart(3, '0')}`;
  if (r.id !== expected) fail(`règles: ${r.id} hors séquence (attendu ${expected})`);
  if (!criterionIds.has(r.criterion_id)) fail(`règles: ${r.id} critère inconnu ${r.criterion_id}`);
  checkCondition(r, r.when);
  if (r.requires_evidence !== (r.basis !== 'missing_data')) fail(`règles: ${r.id} preuve exigée sauf pour les données manquantes`);
  for (const s of [...(r.sectors ?? []), ...(r.exclude_sectors ?? [])]) if (!sectorIds.has(s)) fail(`règles: ${r.id} secteur inconnu ${s}`);
  const expectedEffort = r.priority.ease >= 80 ? 'low' : r.priority.ease >= 55 ? 'medium' : 'high';
  if (r.effort !== expectedEffort) fail(`règles: ${r.id} effort ${r.effort} incohérent avec la facilité ${r.priority.ease}`);
  if ((r.cost_fcfa === 0) !== (r.priority.affordability === 100)) fail(`règles: ${r.id} coût nul ⇔ accessibilité financière 100`);
});
if (new Set(structuredIds).size !== structuredIds.length) fail('règles: identifiants en double');
const covered = new Set(structured.rules.map((r) => r.criterion_id));
for (const c of criterionIds) if (!covered.has(c)) fail(`règles: aucun conseil pour le critère ${c}`);
for (const s of rules) {
  const r = structured.rules.find((x) => x.id === s.id);
  if (r === undefined || r.criterion_id !== s.criterion_id) fail(`règles: ${s.id} du kit absente ou sur un autre critère`);
}

const formats = data['frameworks/visual-formats.json'].formats;
const formatIds = formats.map((f) => f.id);
if (new Set(formatIds).size !== formatIds.length) fail('formats: identifiants en double');

if (errors.length) {
  console.error(`✗ Référentiels invalides (${errors.length} erreur(s)) :`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`✓ Référentiels valides : ${ref.dimensions.length} dimensions, ${criterionIds.size} critères, ${Object.keys(ref.platform_weights).length} plateformes, ${rules.length} règles, ${Object.keys(data['frameworks/sectors.json']).length} secteurs (version ${ref.version}), lexique éditorial ${lexicon.version} (${phraseCount} expressions), ${formats.length} formats d'image, ${facts.size} faits, ${structured.rules.length} règles structurées.`);
