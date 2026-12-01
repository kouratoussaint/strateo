#!/usr/bin/env node
// Génère le lexique éditorial pour TypeScript et Dart depuis frameworks/editorial-lexicon.json.
// Usage : node scripts/generate-lexicon.mjs [--check]  (--check échoue si les fichiers ne sont pas à jour)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lex = JSON.parse(readFileSync(join(root, 'frameworks/editorial-lexicon.json'), 'utf8'));
const check = process.argv.includes('--check');
const header = 'GÉNÉRÉ par scripts/generate-lexicon.mjs depuis frameworks/editorial-lexicon.json — ne pas modifier à la main.';
const LISTS = [
  ['PROMOTION', 'promotion'],
  ['TRUST', 'trust'],
  ['PAYMENT_DELIVERY', 'payment_delivery'],
  ['OPENING_HOURS', 'opening_hours'],
  ['LOCATION', 'location'],
];
const camel = (s) => s.toLowerCase().replace(/_([a-z])/g, (_, c) => c.toUpperCase());
// Échappement \uXXXX des caractères non ASCII : fichiers générés lisibles et sans ambiguïté.
const esc = (s) => JSON.stringify(s).replace(/[^\x20-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const dartStr = (s) => esc(s).replace(/\$/g, '\\$');
const ctaCategories = Object.keys(lex.cta);

function ts() {
  const out = [`// ${header}`, '', `export const LEXICON_VERSION = ${esc(lex.version)};`, ''];
  out.push('export const FOLD: Readonly<Record<string, string>> = {');
  for (const [k, v] of Object.entries(lex.fold)) out.push(`  ${esc(k)}: ${esc(v)},`);
  out.push('};', '');
  out.push(`export const CTA_CATEGORIES = [${ctaCategories.map(esc).join(', ')}] as const;`);
  out.push('export type CtaCategory = (typeof CTA_CATEGORIES)[number];', '');
  out.push('export const CTA: Readonly<Record<CtaCategory, readonly string[]>> = {');
  for (const c of ctaCategories) out.push(`  ${c}: [${lex.cta[c].map(esc).join(', ')}],`);
  out.push('};');
  for (const [name, key] of LISTS) out.push('', `export const ${name}: readonly string[] = [${lex[key].map(esc).join(', ')}];`);
  return out.join('\n') + '\n';
}

function dart() {
  const out = [`// ${header}`, '// ignore_for_file: lines_longer_than_80_chars', '', `const String lexiconVersion = ${dartStr(lex.version)};`, ''];
  out.push('const Map<String, String> fold = {');
  for (const [k, v] of Object.entries(lex.fold)) out.push(`  ${dartStr(k)}: ${dartStr(v)},`);
  out.push('};', '');
  out.push('enum CtaCategory {');
  out.push(ctaCategories.map((c) => `  ${camel(c)}(${dartStr(c)})`).join(',\n') + ';', '');
  out.push('  const CtaCategory(this.wire);', '  final String wire;', '}', '');
  out.push('const Map<CtaCategory, List<String>> cta = {');
  for (const c of ctaCategories) out.push(`  CtaCategory.${camel(c)}: [${lex.cta[c].map(dartStr).join(', ')}],`);
  out.push('};');
  for (const [name, key] of LISTS) out.push('', `const List<String> ${camel(name)} = [${lex[key].map(dartStr).join(', ')}];`);
  return out.join('\n') + '\n';
}

const targets = [
  ['packages/editorial-engine/ts/src/lexicon.g.ts', ts()],
  ['packages/editorial-engine/dart/lib/src/lexicon.g.dart', dart()],
];
let stale = false;
for (const [file, content] of targets) {
  const path = join(root, file);
  if (check) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== content) {
      console.error(`✗ ${file} n'est pas à jour : lancer node scripts/generate-lexicon.mjs`);
      stale = true;
    }
  } else {
    writeFileSync(path, content);
    console.log(`✓ ${file}`);
  }
}
if (stale) process.exit(1);
