import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { appConfig } from "@/lib/config";

let supabaseClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!appConfig.hasSupabaseConfig) {
    return null;
  }

  if (!supabaseClient) {
    supabaseClient = createClient(appConfig.hasSupabaseConfig ? import.meta.env.VITE_SUPABASE_URL! : "", import.meta.env.VITE_SUPABASE_ANON_KEY!);
  }

  return supabaseClient;
}
