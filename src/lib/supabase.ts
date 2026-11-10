import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url: string | undefined = import.meta.env.VITE_SUPABASE_URL;
const key: string | undefined = import.meta.env.VITE_SUPABASE_ANON_KEY;

/**
 * Cloud accounts and sync. Null until VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set, in which case
 * the app runs in on-device mode with local accounts, exactly as before.
 */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;
export const cloudEnabled = supabase !== null;

/** Access token for calls to our own API (coach, plan). Null when signed out or in on-device mode. */
export async function accessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Headers for our own API. Carries the cloud session when there is one, since the server can require it. */
export async function apiHeaders(): Promise<Record<string, string>> {
  const token = await accessToken();
  return { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) };
}
