/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL for online play. Unset = online play disabled. */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase publishable (or legacy anon) key. Safe to ship: the tables are deliberately public. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
