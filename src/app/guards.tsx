import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthProvider";
import type { AppRole } from "@/lib/types";

export function RequireAuth() {
  const { sessionProfile, isLoading } = useAuth();

  if (isLoading) {
    return <div className="page-state">Loading session...</div>;
  }

  if (!sessionProfile) {
    return <Navigate replace to="/login" />;
  }

  return <Outlet />;
}

export function PublicOnlyRoute() {
  const { sessionProfile, isLoading } = useAuth();

  if (isLoading) {
    return <div className="page-state">Loading session...</div>;
  }

  if (sessionProfile) {
    return <Navigate replace to="/app/board" />;
  }

  return <Outlet />;
}

export function RoleGate({ roles }: { roles: AppRole[] }) {
  const { sessionProfile } = useAuth();
  const role = sessionProfile?.profile.app_role;

  if (!role || !roles.includes(role)) {
    return <Navigate replace to="/app/board" />;
  }

  return <Outlet />;
}
