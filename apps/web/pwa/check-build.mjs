// Vérifie le service worker d'un build Web (ADR-0030) : chaque fichier listé existe, tout le code de l'application est
// pris en charge (préchargé ou à la demande), aucun son n'est listé. Usage : node pwa/check-build.mjs <dossier dist>
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const source = readFileSync(join(dist, 'sw.js'), 'utf8');
const list = (name) => JSON.parse(new RegExp(`const ${name} = (\\[.*?\\]);`, 's').exec(source)?.[1] ?? 'null');
const precache = list('PRECACHE');
const onDemand = list('ON_DEMAND');
const errors = [];
if (!Array.isArray(precache) || !Array.isArray(onDemand)) errors.push('listes introuvables dans sw.js');
else {
  for (const path of [...precache, ...onDemand]) {
    if (!existsSync(join(dist, path === '/' ? 'index.html' : path))) errors.push(`fichier listé absent : ${path}`);
    if (path.startsWith('/sounds/')) errors.push(`son listé : ${path}`);
  }
  if (!precache.includes('/')) errors.push('page « / » non préchargée');
  const handled = new Set([...precache, ...onDemand]);
  for (const name of readdirSync(join(dist, 'assets'))) {
    if (/\.(js|css)$/.test(name) && !handled.has(`/assets/${name}`)) errors.push(`code non pris en charge : /assets/${name}`);
  }
}
if (errors.length > 0) {
  for (const e of errors) console.error(`::error::Service worker : ${e}`);
  process.exit(1);
}
console.log(`Service worker vérifié : ${precache.length} fichiers préchargés, ${onDemand.length} à la demande.`);
