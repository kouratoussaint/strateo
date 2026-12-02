import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';

export type BuiltFile = {
  /** Chemin servi (« /assets/index-abc.js »). */
  readonly path: string;
  readonly content: string | Uint8Array;
  /** Module d'entrée d'un morceau chargé à la demande (import dynamique), s'il y en a un. */
  readonly dynamicEntry?: string;
};

export type ServiceWorkerOptions = {
  /** Morceaux chargés à la demande gardés hors du préchargement (module d'entrée reconnu). */
  readonly onDemandModules: readonly RegExp[];
  /** Fichiers gardés hors du préchargement, mis en cache à la première utilisation. */
  readonly onDemandPaths: readonly RegExp[];
  /** Fichiers jamais pris en charge par le service worker. */
  readonly ignoredPaths: readonly RegExp[];
};

/** Fichiers du dossier public, chemins servis (« /icon-192.png »). */
function publicFiles(dir: string): BuiltFile[] {
  const out: BuiltFile[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push({ path: `/${relative(dir, full).split(sep).join('/')}`, content: readFileSync(full) });
    }
  };
  walk(dir);
  return out;
}

/** Jamais en cache : cartes de source, en-têtes d'hébergement, licences, le worker lui-même. */
const technical = (path: string) => path.endsWith('.map') || path.endsWith('.txt') || path === '/sw.js' || path === '/_headers';

/**
 * Source du service worker. Trois listes : préchargé à l'installation (l'application), mis en cache à la première
 * utilisation (morceaux lourds et facultatifs), ignoré. La version dérive du contenu de tous les fichiers pris en
 * charge : un fichier modifié, même sans changement de nom, produit une nouvelle version.
 */
export function buildServiceWorker(template: string, files: readonly BuiltFile[], options: ServiceWorkerOptions): string {
  const handled = files
    .filter((f) => !technical(f.path) && !options.ignoredPaths.some((re) => re.test(f.path)))
    .sort((a, b) => a.path.localeCompare(b.path));
  const onDemand = (f: BuiltFile) =>
    options.onDemandPaths.some((re) => re.test(f.path)) ||
    (f.dynamicEntry !== undefined && options.onDemandModules.some((re) => re.test(f.dynamicEntry ?? '')));
  const hash = createHash('sha256');
  for (const f of handled) hash.update(f.path).update('\0').update(f.content).update('\0');
  // La page est servie à « / » (et à toute adresse de l'application) : elle est mise en cache sous ce nom.
  const precache = ['/', ...handled.filter((f) => !onDemand(f) && f.path !== '/index.html').map((f) => f.path)];
  const later = handled.filter(onDemand).map((f) => f.path);
  return template
    .replace('__VERSION__', hash.digest('hex').slice(0, 16))
    .replace('__PRECACHE__', JSON.stringify(precache))
    .replace('__ON_DEMAND__', JSON.stringify(later));
}

/** Plugin de build : écrit /sw.js à partir des fichiers produits et du dossier public (ADR-0030). */
export function strateoServiceWorker(options: ServiceWorkerOptions & { publicDir: string; template: string }): Plugin {
  return {
    name: 'strateo-service-worker',
    apply: 'build',
    // Après les autres extensions : la page HTML et tous les fichiers produits sont déjà dans le lot.
    enforce: 'post',
    generateBundle(_, bundle) {
      const built: BuiltFile[] = Object.values(bundle).map((item) =>
        item.type === 'chunk'
          ? { path: `/${item.fileName}`, content: item.code, dynamicEntry: item.isDynamicEntry ? (item.facadeModuleId ?? undefined) : undefined }
          : { path: `/${item.fileName}`, content: item.source },
      );
      const source = buildServiceWorker(readFileSync(options.template, 'utf8'), [...built, ...publicFiles(options.publicDir)], options);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}
