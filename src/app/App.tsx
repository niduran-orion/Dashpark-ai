import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/AppShell";
import { PublicOnlyRoute, RequireAuth, RoleGate } from "@/app/guards";
import { LoginPage } from "@/features/auth/LoginPage";
import { AdminDashboardPage } from "@/features/admin/AdminDashboardPage";
import { AdminInventoryPage } from "@/features/admin/AdminInventoryPage";
import { MyReservationsPage } from "@/features/reservations/MyReservationsPage";
import { ReservationBoardPage } from "@/features/reservations/ReservationBoardPage";
import { useAuth } from "@/features/auth/AuthProvider";
import type { AppRole } from "@/lib/types";

function HomeRedirect() {
  const { sessionProfile, isLoading } = useAuth();

  if (isLoading) {
    return <div className="page-state">Loading app...</div>;
  }

  return <Navigate replace to={sessionProfile ? "/app/board" : "/login"} />;
}

export function App() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route path="/app" element={<AppShell />}>
          <Route index element={<Navigate replace to="board" />} />
          <Route path="board" element={<ReservationBoardPage />} />
          <Route path="reservations" element={<MyReservationsPage />} />
          <Route element={<RoleGate roles={["admin", "secretary"] as AppRole[]} />}>
            <Route path="admin">
              <Route index element={<Navigate replace to="inventory" />} />
              <Route path="inventory" element={<AdminInventoryPage />} />
              <Route path="dashboard" element={<AdminDashboardPage />} />
            </Route>
          </Route>
        </Route>
      </Route>

      <Route path="/" element={<HomeRedirect />} />
      <Route path="*" element={<Navigate replace to="/" />} />
    </Routes>
  );
}
