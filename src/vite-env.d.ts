/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_NAME?: string;
  readonly VITE_COMPANY_NAME?: string;
  readonly VITE_COMPANY_DOMAIN?: string;
  readonly VITE_TIME_ZONE?: string;
  readonly VITE_AUTH_MODE?: "mock" | "supabase";
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_CHAT_SPACE_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
