#!/usr/bin/env node
// Génère les tokens de design pour le Web (CSS) et Android (Dart) depuis design/tokens.json.
// Usage : node scripts/generate-tokens.mjs [--check]  (--check échoue si les fichiers ne sont pas à jour)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const t = JSON.parse(readFileSync(join(root, 'design/tokens.json'), 'utf8'));
const check = process.argv.includes('--check');
const header = 'GÉNÉRÉ par scripts/generate-tokens.mjs depuis design/tokens.json — ne pas modifier à la main.';

const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/_/g, '-').toLowerCase();

function themeVars(mode) {
  const c = t.colors;
  const base = c[mode];
  const acc = c.accessible[mode];
  const vars = {
    background: base.background,
    surface: base.surface,
    text: base.text,
    'text-secondary': acc.secondaryText,
    border: base.border,
    'input-border': acc.inputBorder,
    'primary-text': acc.primaryText,
    'info-text': acc.infoText,
    'success-text': acc.successText,
    'warning-text': acc.warningText,
    'error-text': acc.errorText,
  };
  return Object.entries(vars).map(([k, v]) => `  --st-${k}: ${v};`).join('\n');
}

function css() {
  const c = t.colors;
  const lines = [`/* ${header} */`, ':root {'];
  for (const [k, v] of Object.entries(c.brand)) lines.push(`  --st-brand-${kebab(k)}: ${v};`);
  for (const [k, v] of Object.entries(c.semantic)) if (!k.startsWith('$')) lines.push(`  --st-${kebab(k)}: ${v};`);
  lines.push(`  --st-font-family: '${t.font.family} Variable', '${t.font.family}', system-ui, sans-serif;`);
  for (const [k, v] of Object.entries(t.font.sizes)) lines.push(`  --st-font-size-${kebab(k)}: ${v / 16}rem;`);
  for (const [k, v] of Object.entries(t.font.line_heights)) lines.push(`  --st-line-height-${kebab(k)}: ${v / 16}rem;`);
  for (const [k, v] of Object.entries(t.font.weights)) lines.push(`  --st-font-weight-${kebab(k)}: ${v};`);
  t.spacing.forEach((v) => lines.push(`  --st-space-${v}: ${v}px;`));
  for (const [k, v] of Object.entries(t.layout)) lines.push(`  --st-${kebab(k)}: ${v}px;`);
  for (const [k, v] of Object.entries(t.radius)) lines.push(`  --st-radius-${kebab(k)}: ${v}px;`);
  for (const [k, v] of Object.entries(t.sizes)) lines.push(`  --st-size-${kebab(k)}: ${v}px;`);
  for (const [k, v] of Object.entries(t.motion_ms)) lines.push(`  --st-motion-${kebab(k)}: ${v}ms;`);
  lines.push(`  --st-motion-offset: ${t.motion.offset_dp}px;`);
  lines.push(`  --st-motion-easing: ${t.motion.easing};`);
  lines.push(`  --st-tap-scale: ${t.motion.tap_scale};`);
  lines.push('  color-scheme: light;');
  lines.push(themeVars('light'));
  lines.push('}', '');
  lines.push(':root[data-theme="dark"] {', '  color-scheme: dark;', themeVars('dark'), '}', '');
  lines.push('@media (prefers-color-scheme: dark) {', '  :root:not([data-theme="light"]):not([data-theme="dark"]) {', '    color-scheme: dark;');
  lines.push(themeVars('dark').replace(/^ {2}/gm, '    '), '  }', '}', '');
  lines.push('@media (prefers-reduced-motion: reduce) {', '  :root {');
  for (const k of Object.keys(t.motion_ms)) lines.push(`    --st-motion-${kebab(k)}: 0ms;`);
  lines.push('    --st-motion-offset: 0px;', '  }', '}', '');
  // Animations réduites choisies dans l'application (préférence enregistrée sur l'appareil).
  lines.push(":root[data-motion='reduce'] {");
  for (const k of Object.keys(t.motion_ms)) lines.push(`  --st-motion-${kebab(k)}: 0ms;`);
  lines.push('  --st-motion-offset: 0px;', '}', '');
  return lines.join('\n');
}

const hex = (h) => `Color(0xFF${h.replace('#', '').toUpperCase()})`;

function dart() {
  const c = t.colors;
  const out = [`// ${header}`, '// ignore_for_file: constant_identifier_names', '', "import 'package:flutter/painting.dart';", ''];
  out.push('/// Couleurs officielles (palette inchangée, ADR-0004).', 'abstract final class StBrand {');
  for (const [k, v] of Object.entries(c.brand)) out.push(`  static const ${k} = ${hex(v)};`);
  out.push('}', '', '/// Rôles sémantiques.', 'abstract final class StSemantic {');
  for (const [k, v] of Object.entries(c.semantic)) if (!k.startsWith('$')) out.push(`  static const ${k} = ${hex(v)};`);
  out.push('}', '');
  for (const mode of ['light', 'dark']) {
    const name = mode === 'light' ? 'StLight' : 'StDark';
    out.push(`/// Thème ${mode === 'light' ? 'clair' : 'sombre'} (texte : variantes accessibles AA).`, `abstract final class ${name} {`);
    for (const [k, v] of Object.entries(c[mode])) out.push(`  static const ${k} = ${hex(v)};`);
    for (const [k, v] of Object.entries(c.accessible[mode])) out.push(`  static const ${k} = ${hex(v)};`);
    out.push('}', '');
  }
  out.push('abstract final class StColors {', `  static const warning = ${hex(c.warning)};`, `  static const error = ${hex(c.error)};`, '}', '');
  out.push('abstract final class StType {', `  static const family = '${t.font.family}';`);
  for (const k of Object.keys(t.font.sizes)) {
    out.push(`  static const ${k}Size = ${t.font.sizes[k]}.0;`);
    out.push(`  static const ${k}Height = ${t.font.line_heights[k]}.0;`);
    out.push(`  static const ${k}Weight = ${t.font.weights[k]};`);
  }
  out.push('}', '');
  out.push('abstract final class StSpace {', `  static const scale = <double>[${t.spacing.map((v) => `${v}`).join(', ')}];`);
  for (const [k, v] of Object.entries(t.layout)) out.push(`  static const ${k.replace(/_([a-z])/g, (_, l) => l.toUpperCase())} = ${v}.0;`);
  out.push('}', '');
  out.push('abstract final class StRadius {');
  for (const [k, v] of Object.entries(t.radius)) out.push(`  static const ${k} = ${v}.0;`);
  out.push('}', '', 'abstract final class StSize {');
  for (const [k, v] of Object.entries(t.sizes)) out.push(`  static const ${k.replace(/_([a-z])/g, (_, l) => l.toUpperCase())} = ${v}.0;`);
  out.push('}', '', '/// Durées (ms). Courbe : ease-out ; déplacement 8 dp ; échelle au toucher 0,97.', 'abstract final class StMotion {');
  for (const [k, v] of Object.entries(t.motion_ms)) out.push(`  static const ${k.replace(/_([a-z])/g, (_, l) => l.toUpperCase())} = Duration(milliseconds: ${v});`);
  out.push(`  static const offset = ${t.motion.offset_dp}.0;`, `  static const tapScale = ${t.motion.tap_scale};`, '}', '');
  out.push('abstract final class StSounds {', `  static const defaultEnabled = ${t.sounds.default_enabled};`);
  out.push(`  static const files = <String>[${t.sounds.files.map((f) => `'${f}'`).join(', ')}];`, '}', '');
  return out.join('\n');
}

const targets = [
  ['apps/web/src/styles/tokens.css', css()],
  ['apps/android/lib/design/tokens.g.dart', dart()],
];

let stale = false;
for (const [rel, content] of targets) {
  const path = join(root, rel);
  if (check) {
    const current = existsSync(path) ? readFileSync(path, 'utf8') : '';
    if (current !== content) {
      console.error(`✗ ${rel} n'est pas à jour : exécuter node scripts/generate-tokens.mjs`);
      stale = true;
    }
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    console.log(`✓ ${rel}`);
  }
}
if (stale) process.exit(1);
if (check) console.log('✓ Tokens générés à jour.');
