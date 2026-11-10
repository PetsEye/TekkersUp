/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL and anon (public) key. Leave unset to run with on-device accounts only. */
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** Coach API endpoint when it is deployed separately from the web app. */
  readonly VITE_COACH_URL?: string;
}
