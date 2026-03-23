import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AppRole, AuthSessionProfile, Profile } from "@/lib/types";
import { appConfig } from "@/lib/config";
import { getSupabaseClient } from "@/lib/supabase";
import { clearMockSession, getMockCurrentProfile, readMockState, setCurrentMockProfileId } from "@/lib/mockSeed";

interface AuthContextValue {
  isMockMode: boolean;
  isLoading: boolean;
  sessionProfile: AuthSessionProfile | null;
  accessBlockedReason: string | null;
  signInWithGoogle: () => Promise<void>;
  signInAsDemo: (role: AppRole) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function buildProfileFromMock(role: AppRole): Profile {
  const state = readMockState();
  const fallback = state.profiles.find((profile) => profile.app_role === role) ?? state.profiles[0];
  return fallback;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const isMockMode = appConfig.authMode === "mock" || !appConfig.hasSupabaseConfig;
  const client = getSupabaseClient();
  const [isLoading, setIsLoading] = useState(true);
  const [sessionProfile, setSessionProfile] = useState<AuthSessionProfile | null>(null);
  const [accessBlockedReason, setAccessBlockedReason] = useState<string | null>(null);

  const loadMockSession = () => {
    const profile = getMockCurrentProfile();
    if (!profile) {
      setSessionProfile(null);
      return;
    }
    setSessionProfile({ profile, access_mode: "mock" });
  };

  const loadSupabaseSession = async () => {
    if (!client) {
      setSessionProfile(null);
      return;
    }

    const { data } = await client.auth.getSession();
    const session = data.session;
    if (!session?.user) {
      setSessionProfile(null);
      return;
    }

    const email = session.user.email ?? "";
    if (email && !email.toLowerCase().endsWith(`@${appConfig.companyDomain.toLowerCase()}`)) {
      setAccessBlockedReason(`Solo se permite acceso corporativo de ${appConfig.companyDomain}.`);
      await client.auth.signOut();
      setSessionProfile(null);
      return;
    }

    const { data: profileData, error } = await client.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
    if (error) {
      setAccessBlockedReason(error.message);
      setSessionProfile(null);
      return;
    }

    if (!profileData) {
      setAccessBlockedReason("No existe un perfil habilitado para este usuario.");
      setSessionProfile(null);
      return;
    }

    const profile = profileData as Profile;
    if (!profile.is_active) {
      setAccessBlockedReason("Tu perfil está deshabilitado.");
      setSessionProfile(null);
      return;
    }

    setAccessBlockedReason(null);
    setSessionProfile({ profile, access_mode: "supabase" });
  };

  const refreshSession = async () => {
    setIsLoading(true);
    try {
      if (isMockMode) {
        loadMockSession();
      } else {
        await loadSupabaseSession();
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void refreshSession();
  }, []);

  useEffect(() => {
    if (isMockMode) {
      return;
    }

    if (!client) {
      return;
    }

    const { data } = client.auth.onAuthStateChange(() => {
      void refreshSession();
    });

    return () => {
      data.subscription.unsubscribe();
    };
  }, [client, isMockMode]);

  const signInWithGoogle = async () => {
    setAccessBlockedReason(null);
    if (isMockMode) {
      await signInAsDemo("employee");
      return;
    }

    if (!client) {
      setAccessBlockedReason("No se configuró Supabase.");
      return;
    }

    await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        queryParams: {
          hd: appConfig.companyDomain,
        },
      },
    });
  };

  const signInAsDemo = async (role: AppRole) => {
    if (!isMockMode) {
      setAccessBlockedReason("El acceso demo sólo está disponible en modo mock.");
      return;
    }
    const profile = buildProfileFromMock(role);
    setCurrentMockProfileId(profile.id);
    setSessionProfile({ profile, access_mode: "mock" });
    setAccessBlockedReason(null);
  };

  const signOut = async () => {
    setAccessBlockedReason(null);
    if (isMockMode) {
      clearMockSession();
      setSessionProfile(null);
      return;
    }

    if (client) {
      await client.auth.signOut();
    }
    setSessionProfile(null);
  };

  const value = useMemo<AuthContextValue>(
    () => ({
      isMockMode,
      isLoading,
      sessionProfile,
      accessBlockedReason,
      signInWithGoogle,
      signInAsDemo,
      signOut,
      refreshSession,
    }),
    [accessBlockedReason, isLoading, isMockMode, sessionProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
}
