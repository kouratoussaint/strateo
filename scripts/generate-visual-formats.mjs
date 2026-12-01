#!/usr/bin/env node
// Génère les formats d'image recommandés pour TypeScript et Dart depuis frameworks/visual-formats.json.
// Usage : node scripts/generate-visual-formats.mjs [--check]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'frameworks/visual-formats.json'), 'utf8'));
const check = process.argv.includes('--check');
const header = 'GÉNÉRÉ par scripts/generate-visual-formats.mjs depuis frameworks/visual-formats.json — ne pas modifier à la main.';
const esc = (s) => JSON.stringify(s).replace(/[^\x20-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const dartStr = (s) => esc(s).replace(/\$/g, '\\$');

const ts = [
  `// ${header}`,
  '',
  'export interface RecommendedFormat {',
  '  readonly id: string;',
  '  readonly platform: string;',
  '  readonly usage: string;',
  '  readonly width: number;',
  '  readonly height: number;',
  '}',
  '',
  `export const FORMATS_VERSION = ${esc(data.version)};`,
  `export const FORMATS_VERIFIED_AT = ${esc(data.verified_at)};`,
  `export const RATIO_TOLERANCE = ${data.ratio_tolerance};`,
  '',
  'export const RECOMMENDED_FORMATS: readonly RecommendedFormat[] = [',
  ...data.formats.map(
    (f) => `  { id: ${esc(f.id)}, platform: ${esc(f.platform)}, usage: ${esc(f.usage)}, width: ${f.width}, height: ${f.height} },`,
  ),
  '];',
  '',
].join('\n');

const dart = [
  `// ${header}`,
  '',
  'class RecommendedFormat {',
  '  const RecommendedFormat(this.id, this.platform, this.usage, this.width, this.height);',
  '  final String id;',
  '  final String platform;',
  '  final String usage;',
  '  final int width;',
  '  final int height;',
  '}',
  '',
  `const String formatsVersion = ${dartStr(data.version)};`,
  `const String formatsVerifiedAt = ${dartStr(data.verified_at)};`,
  `const double ratioTolerance = ${data.ratio_tolerance};`,
  '',
  'const List<RecommendedFormat> recommendedFormats = [',
  ...data.formats.map(
    (f) => `  RecommendedFormat(${dartStr(f.id)}, ${dartStr(f.platform)}, ${dartStr(f.usage)}, ${f.width}, ${f.height}),`,
  ),
  '];',
  '',
].join('\n');

let stale = false;
for (const [file, content] of [
  ['packages/visual-engine/ts/src/formats.g.ts', ts],
  ['packages/visual-engine/dart/lib/src/formats.g.dart', dart],
]) {
  const path = join(root, file);
  if (check) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== content) {
      console.error(`✗ ${file} n'est pas à jour : lancer node scripts/generate-visual-formats.mjs`);
      stale = true;
    }
  } else {
    writeFileSync(path, content);
    console.log(`✓ ${file}`);
  }
}
if (stale) process.exit(1);
