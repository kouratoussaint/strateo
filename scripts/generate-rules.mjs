#!/usr/bin/env node
// Intègre les règles structurées, le catalogue des faits et la notation Core aux moteurs TypeScript et Dart
// (texte JSON validé au chargement), et génère la migration de données des règles.
// Usage : node scripts/generate-rules.mjs [--check]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const rules = read('frameworks/recommendation-rules.json');
const scoring = read('frameworks/core-scoring.json');
const facts = read('frameworks/fact-catalog.json');
const ref = read('frameworks/reference.json');
const check = process.argv.includes('--check');
const header = 'GÉNÉRÉ par scripts/generate-rules.mjs depuis frameworks/recommendation-rules.json et frameworks/fact-catalog.json — ne pas modifier à la main.';
// JSON compact, caractères non ASCII échappés : identique en TS et Dart, sans ambiguïté d'encodage.
const asciiJson = (v) => JSON.stringify(v).replace(/[^\x20-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const rulesJson = asciiJson(rules);
const factsJson = asciiJson(facts);
const scoringJson = asciiJson(scoring);
if ([rulesJson, factsJson, scoringJson].some((j) => j.includes("'''"))) throw new Error('séquence interdite');

const ts = `// ${header}\n\nexport const RULES_JSON = ${JSON.stringify(rulesJson)};\n\nexport const FACTS_JSON = ${JSON.stringify(factsJson)};\n`;
const dart = `// ${header}\n// ignore_for_file: lines_longer_than_80_chars\n\nconst String rulesJson = r'''${rulesJson}''';\n\nconst String factsJson = r'''${factsJson}''';\n`;

const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const arr = (xs) => (xs === undefined ? 'null' : `array[${xs.map(q).join(', ')}]::text[]`);
const sql = [
  `-- ${header}`,
  `-- Règles structurées ${rules.version} du référentiel ${ref.version} (brouillon) : insertion ou mise à jour, jamais de suppression.`,
  '',
  'insert into public.recommendation_rules (framework_version, id, criterion_id, trigger_text, action, requires_evidence, kpi, cost_fcfa,',
  '  priority_inputs, condition, basis, effort, override, platforms, sectors, exclude_sectors, example) values',
  rules.rules
    .map(
      (r) =>
        `  (${q(rules.framework_version)}, ${q(r.id)}, ${q(r.criterion_id)}, ${q(r.title)}, ${q(r.action)}, ${r.requires_evidence}, ${q(r.kpi)}, ${q(r.cost_fcfa)},\n` +
        `   ${q(JSON.stringify(r.priority))}::jsonb, ${q(JSON.stringify(r.when))}::jsonb, ${q(r.basis)}, ${q(r.effort)}, ${q(r.override)}, ${arr(r.platforms)}, ${arr(r.sectors)}, ${arr(r.exclude_sectors)}, ${q(r.example)})`,
    )
    .join(',\n'),
  'on conflict (framework_version, id) do update set',
  '  criterion_id = excluded.criterion_id, trigger_text = excluded.trigger_text, action = excluded.action,',
  '  requires_evidence = excluded.requires_evidence, kpi = excluded.kpi, cost_fcfa = excluded.cost_fcfa,',
  '  priority_inputs = excluded.priority_inputs, condition = excluded.condition, basis = excluded.basis, effort = excluded.effort,',
  '  override = excluded.override, platforms = excluded.platforms, sectors = excluded.sectors,',
  '  exclude_sectors = excluded.exclude_sectors, example = excluded.example;',
  '',
].join('\n');

const scoringHeader = 'GÉNÉRÉ par scripts/generate-rules.mjs depuis frameworks/core-scoring.json — ne pas modifier à la main.';
const scoringTs = `// ${scoringHeader}\n\nexport const SCORING_JSON = ${JSON.stringify(scoringJson)};\n`;
const scoringDart = `// ${scoringHeader}\n// ignore_for_file: lines_longer_than_80_chars\n\nconst String scoringJson = r'''${scoringJson}''';\n`;

let stale = false;
for (const [file, content] of [
  ['packages/audit-engine/ts/src/data.g.ts', scoringTs],
  ['packages/audit-engine/dart/lib/src/data.g.dart', scoringDart],
  ['packages/recommendation-engine/ts/src/data.g.ts', ts],
  ['packages/recommendation-engine/dart/lib/src/data.g.dart', dart],
  // Une migration par version des règles : celles déjà appliquées en production ne sont jamais réécrites (ADR-0054).
  ['supabase/migrations/20261203090000_regles_1_1_donnees.sql', sql],
]) {
  const path = join(root, file);
  if (check) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== content) {
      console.error(`✗ ${file} n'est pas à jour : lancer node scripts/generate-rules.mjs`);
      stale = true;
    }
  } else {
    writeFileSync(path, content);
    console.log(`✓ ${file}`);
  }
}
if (stale) process.exit(1);
