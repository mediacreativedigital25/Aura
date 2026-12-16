import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedUrl = '';
let cachedKey = '';

export function getSupabaseClient(settings?: {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseSyncEnabled?: boolean;
}): SupabaseClient | null {
  const url =
    settings?.supabaseUrl ||
    (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_SUPABASE_URL) ||
    '';
  const key =
    settings?.supabaseAnonKey ||
    (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_SUPABASE_ANON_KEY) ||
    '';

  if (!url || !key || settings?.supabaseSyncEnabled === false) {
    return null;
  }

  if (cachedClient && cachedUrl === url && cachedKey === key) {
    return cachedClient;
  }

  try {
    cachedClient = createClient(url, key);
    cachedUrl = url;
    cachedKey = key;
    return cachedClient;
  } catch (err) {
    console.error('Failed to initialize Supabase client for Zyvora:', err);
    return null;
  }
}
