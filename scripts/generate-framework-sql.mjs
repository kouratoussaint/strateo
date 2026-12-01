#!/usr/bin/env node
// Génère la migration de données du référentiel depuis frameworks/*.json.
// Usage : node scripts/generate-framework-sql.mjs [--check]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const ref = read('frameworks/reference.json');
const sectors = read('frameworks/sectors.json');
const rules = read('frameworks/rules.seed.json');
const target = join(root, 'supabase/migrations/20261201180300_referentiel_v1_donnees.sql');

const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const v = ref.version;
const lines = [
  '-- GÉNÉRÉ par scripts/generate-framework-sql.mjs depuis frameworks/*.json — ne pas modifier à la main.',
  `-- Référentiel ${v} (brouillon : calibration requise, docs/specifications/04-score.md).`,
  '',
  'insert into public.audit_frameworks (version, status, coverage_min, calibration_required) values',
  `  (${q(v)}, 'draft', ${ref.coverage_min}, ${ref.calibration_required});`,
  '',
  'insert into public.audit_dimensions (framework_version, id, weight, position) values',
  ref.dimensions.map((d, i) => `  (${q(v)}, ${q(d.id)}, ${d.weight}, ${i + 1})`).join(',\n') + ';',
  '',
  'insert into public.audit_criteria (framework_version, id, dimension_id, label, weight, method, position) values',
  ref.dimensions
    .flatMap((d) => d.criteria.map((c, i) => `  (${q(v)}, ${q(c.id)}, ${q(d.id)}, ${q(c.label)}, ${c.weight}, ${q(c.method)}, ${i + 1})`))
    .join(',\n') + ';',
  '',
  'insert into public.platform_weights (framework_version, platform, dimension_id, weight) values',
  Object.entries(ref.platform_weights)
    .flatMap(([p, w]) => ref.dimensions.map((d) => `  (${q(v)}, ${q(p)}, ${q(d.id)}, ${w[d.id]})`))
    .join(',\n') + ';',
  '',
  'insert into public.sector_profiles (framework_version, sector_id, focus) values',
  Object.entries(sectors).map(([id, focus]) => `  (${q(v)}, ${q(id)}, ${q(focus)})`).join(',\n') + ';',
  '',
  'insert into public.recommendation_rules (framework_version, id, criterion_id, trigger_text, action, requires_evidence, kpi, cost_fcfa) values',
  rules
    .map((r) => `  (${q(v)}, ${q(r.id)}, ${q(r.criterion_id)}, ${q(r.trigger)}, ${q(r.action)}, ${r.requires_evidence}, ${q(r.kpi)}, ${q(r.cost_fcfa)})`)
    .join(',\n') + ';',
  '',
];
const content = lines.join('\n');

if (process.argv.includes('--check')) {
  const current = existsSync(target) ? readFileSync(target, 'utf8') : '';
  if (current !== content) {
    console.error('✗ Migration du référentiel désynchronisée : node scripts/generate-framework-sql.mjs');
    process.exit(1);
  }
  console.log('✓ Migration du référentiel synchronisée avec frameworks/*.json.');
} else {
  writeFileSync(target, content);
  console.log(`✓ ${target.replace(root + '/', '')}`);
}
