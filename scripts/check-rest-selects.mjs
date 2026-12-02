#!/usr/bin/env node
// Rejoue les lectures des applications contre une vraie API Supabase (ADR-0053) : chaque requête de
// tests/fixtures/rest/*-selects.json (capturées par les tests des clients Web et Android) doit être acceptée par
// PostgREST : colonnes existantes, imbrications reliées par une clé étrangère. Lecture seule.
// Usage : REST_URL=http://127.0.0.1:54321 REST_KEY=<clé publique> [REST_SERVICE_KEY=<clé d'administration LOCALE>]
//   node scripts/check-rest-selects.mjs
// Avec REST_SERVICE_KEY (pile locale de la CI uniquement) : lecture sous la RLS d'un compte de test connecté ; sans,
// lecture anonyme, où seul un refus de structure compte comme échec.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const base = process.env.REST_URL?.replace(/\/$/, '');
const key = process.env.REST_KEY;
if (!base || !key) {
  console.error('REST_URL et REST_KEY sont requis.');
  process.exit(2);
}
const dir = new URL('../tests/fixtures/rest/', import.meta.url).pathname;
const selects = [...new Set(readdirSync(dir).filter((f) => f.endsWith('-selects.json')).flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))))].sort();

let token = key;
const signedIn = Boolean(process.env.REST_SERVICE_KEY);
if (signedIn) {
  // Pile locale seulement : compte de test confirmé créé avec la clé d'administration locale, puis connexion.
  const email = `contrat-${Date.now()}@test.local`;
  const password = 'Contrat-de-test-1';
  const admin = process.env.REST_SERVICE_KEY;
  const created = await fetch(`${base}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: admin, authorization: `Bearer ${admin}`, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!created.ok) {
    console.error(`Compte de test impossible à créer (${created.status}) : ${(await created.text()).slice(0, 300)}`);
    process.exit(1);
  }
  const session = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await session.json();
  if (!session.ok || !body.access_token) {
    console.error(`Connexion du compte de test impossible (${session.status}) : ${JSON.stringify(body).slice(0, 300)}`);
    process.exit(1);
  }
  token = body.access_token;
}

let failed = 0;
for (const entry of selects) {
  const [table, query] = entry.split('?');
  const url = `${base}/rest/v1/${table}?${query.replace(/^select=(.*)$/, (_, s) => `select=${encodeURIComponent(s)}`)}&limit=1`;
  const res = await fetch(url, { headers: { apikey: key, authorization: `Bearer ${token}` } });
  const text = await res.text();
  // Sans compte (lecture anonyme), un refus de droits est attendu ; un refus de structure (PGRST1xx/2xx, 42703…) jamais.
  const schemaError = /"code":"(PGRST1\d\d|PGRST2\d\d|42703|42P01)"/.test(text);
  const ok = res.ok || (!signedIn && !schemaError && (res.status === 401 || res.status === 403));
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${res.status} ${entry.slice(0, 110)}`);
  if (!ok) {
    failed++;
    console.log(`      ${text.slice(0, 400)}`);
  }
}
console.log(`${selects.length - failed} sur ${selects.length} lectures acceptées par la base.`);
process.exit(failed ? 1 : 0);
