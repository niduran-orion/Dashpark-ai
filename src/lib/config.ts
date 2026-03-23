import { APP_ROLES } from "@/lib/types";

const env = import.meta.env;

const hasSupabaseConfig = Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY);

export const appConfig = {
  appName: env.VITE_APP_NAME ?? "Dashpark-ai",
  companyName: env.VITE_COMPANY_NAME ?? "Orion",
  companyDomain: env.VITE_COMPANY_DOMAIN ?? "orion.global",
  timeZone: env.VITE_TIME_ZONE ?? "America/Santiago",
  chatSpaceId: env.VITE_CHAT_SPACE_ID ?? "",
  authMode: env.VITE_AUTH_MODE ?? (hasSupabaseConfig ? "supabase" : "mock"),
  hasSupabaseConfig,
  demoRoles: APP_ROLES,
} as const;
