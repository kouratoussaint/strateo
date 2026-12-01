/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** « 1 » : inclut le laboratoire des moteurs dans un build (ADR-0014). Toujours inclus en développement. */
  readonly VITE_LABORATOIRE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
