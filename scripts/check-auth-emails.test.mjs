// Garde-fous des e-mails d'authentification : modèles français déclarés et présents,
// couleurs issues de tokens.json, aucune ressource externe, SMTP jamais dans le dépôt.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

/** Retire les commentaires JSONC sans toucher aux chaînes (les URL contiennent « // »). */
export function stripJsonComments(text) {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      out += c;
      if (c === '\\') out += text[++i] ?? '';
      else if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
      out += c;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2) + 1;
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

const config = JSON.parse(stripJsonComments(readFileSync('supabase/config.jsonc', 'utf8')));
const auth = config.auth;
const templates = auth.email.template ?? {};

function tokenColors() {
  const colors = new Set();
  const walk = (v) => {
    if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) colors.add(v.toUpperCase());
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(JSON.parse(readFileSync('design/tokens.json', 'utf8')).colors);
  return colors;
}

test('lecture JSONC : commentaires retirés, URL intactes', () => {
  const parsed = JSON.parse(stripJsonComments('{\n  // note\n  "u": "http://x/y", /* bloc */ "n": 1,\n}'));
  assert.deepEqual(parsed, { u: 'http://x/y', n: 1 });
});

test("les six messages d'authentification ont un modèle français", () => {
  assert.deepEqual(Object.keys(templates).sort(), ['confirmation', 'email_change', 'invite', 'magic_link', 'reauthentication', 'recovery']);
  for (const [name, { subject, content_path: path }] of Object.entries(templates)) {
    assert.match(subject, /Stratéo/, `${name} : objet sans « Stratéo »`);
    assert.ok(existsSync(path), `${name} : ${path} absent`);
    const html = readFileSync(path, 'utf8');
    assert.match(html, /<html lang="fr">/, `${name} : langue française non déclarée`);
    assert.match(html, /<meta charset="utf-8">/, name);
    const variable = name === 'reauthentication' ? '{{ .Token }}' : '{{ .ConfirmationURL }}';
    assert.ok(html.includes(variable), `${name} : ${variable} manquant`);
    if (name === 'email_change') assert.ok(html.includes('{{ .NewEmail }}'), 'email_change : nouvelle adresse non rappelée');
    assert.match(html, /Ignorez simplement ce message/, `${name} : consigne en cas de demande inconnue manquante`);
  }
});

test('aucune ressource externe ni script dans les modèles', () => {
  for (const { content_path: path } of Object.values(templates)) {
    const html = readFileSync(path, 'utf8');
    assert.doesNotMatch(html, /<script|<img|<link|<iframe|src=|url\(/i, `${path} : ressource externe ou script`);
    for (const href of html.matchAll(/href="([^"]*)"/g))
      assert.equal(href[1], '{{ .ConfirmationURL }}', `${path} : lien autre que celui de Supabase`);
  }
});

test('couleurs des modèles issues de design/tokens.json', () => {
  const allowed = tokenColors();
  for (const { content_path: path } of Object.values(templates)) {
    for (const [hex] of readFileSync(path, 'utf8').matchAll(/#[0-9a-f]{6}\b/gi)) {
      assert.ok(allowed.has(hex.toUpperCase()), `${path} : ${hex} hors tokens.json`);
    }
  }
});

test('durée annoncée « une heure » = otp_expiry', () => {
  assert.equal(auth.email.otp_expiry, 3600);
});

test('SMTP réglé dans le tableau de bord seulement, quota jamais rabaissé', () => {
  // La clé Brevo est un secret : le bloc SMTP reste commenté dans le dépôt (config push ne le touche pas).
  assert.equal(auth.email.smtp, undefined);
  assert.ok(auth.rate_limit.email_sent >= 30, 'email_sent inférieur à la valeur du projet distant');
});
