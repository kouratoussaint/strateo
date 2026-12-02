#!/usr/bin/env node
// Contrôle des opérations destructrices dans des migrations SQL (utilisé par database-deploy).
// Signale DROP <objet>, TRUNCATE et DELETE FROM exécutés par la migration elle-même, y compris dans les
// blocs DO. Les corps de CREATE FUNCTION / PROCEDURE sont ignorés : ils ne s'exécutent pas pendant la
// migration (une fonction qui supprime à la demande d'un utilisateur n'est pas une migration destructrice).
// Usage : node scripts/check-destructive-sql.mjs fichier.sql [...] → code 1 et liste si destructrices.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// TRUNCATE en tant qu'instruction (suivi d'un nom de table), pas le privilège « truncate » d'un GRANT/REVOKE.
const DESTRUCTIVE =
  /\b(drop\s+(table|column|schema|function|procedure|type|policy|view|materialized|index|trigger|constraint|extension|domain|sequence)\b|truncate\s+(?!on\b)[a-z_"]|delete\s+from\b)/i;

/** Retire les commentaires (-- et /* *\/) hors chaînes. Les chaînes restent analysées (SQL dynamique possible). */
function stripComments(sql) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    if (sql.startsWith('--', i)) {
      while (i < sql.length && sql[i] !== '\n') i += 1;
    } else if (sql.startsWith('/*', i)) {
      const end = sql.indexOf('*/', i + 2);
      i = end === -1 ? sql.length : end + 2;
    } else if (sql[i] === "'") {
      const start = i;
      i += 1;
      while (i < sql.length && !(sql[i] === "'" && sql[i + 1] !== "'")) i += sql[i] === "'" ? 2 : 1;
      i += 1;
      out += sql.slice(start, i);
    } else {
      out += sql[i];
      i += 1;
    }
  }
  return out;
}

/** Texte exécuté par la migration : corps des fonctions et procédures retirés, blocs DO conservés. */
export function executedSql(sql) {
  const text = stripComments(sql);
  let out = '';
  let i = 0;
  const tag = /\$([A-Za-z_][A-Za-z0-9_]*)?\$/g;
  while (i < text.length) {
    tag.lastIndex = i;
    const open = tag.exec(text);
    if (!open) {
      out += text.slice(i);
      break;
    }
    const before = text.slice(i, open.index);
    const close = text.indexOf(open[0], open.index + open[0].length);
    const end = close === -1 ? text.length : close + open[0].length;
    const statement = (out + before).slice((out + before).lastIndexOf(';') + 1);
    const isRoutineBody = /\bcreate\s+(or\s+replace\s+)?(function|procedure)\b/i.test(statement);
    out += before + (isRoutineBody ? `${open[0]}${open[0]}` : text.slice(open.index, end));
    i = end;
  }
  return out;
}

export const isDestructive = (sql) => DESTRUCTIVE.test(executedSql(sql));

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const flagged = process.argv.slice(2).filter((f) => isDestructive(readFileSync(f, 'utf8')));
  if (flagged.length > 0) {
    console.log(flagged.join('\n'));
    process.exit(1);
  }
}
