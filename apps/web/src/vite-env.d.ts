/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** « 1 » : inclut le laboratoire des moteurs dans un build (ADR-0015). Toujours inclus en développement. */
  readonly VITE_LABORATOIRE?: string;
  /** Empreinte de la couche de données, calculée au build (ADR-0031). */
  readonly VITE_DATA_SCHEMA?: string;
  /** Version de l'application (package.json), injectée au build et en test. */
  readonly VITE_APP_VERSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
