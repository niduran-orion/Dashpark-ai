import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Badge, Button, LinkButton } from "@/components/ui";
import { appConfig } from "@/lib/config";
import { useAuth } from "@/features/auth/AuthProvider";

const navItems = [
  { to: "/app/board", label: "Reservation board" },
  { to: "/app/reservations", label: "My reservations" },
  { to: "/app/admin/inventory", label: "Admin inventory", adminOnly: true },
  { to: "/app/admin/dashboard", label: "Admin dashboard", adminOnly: true },
];

function canSeeAdminLinks(role?: string) {
  return role === "admin" || role === "secretary";
}

export function AppShell() {
  const { sessionProfile, signOut } = useAuth();
  const location = useLocation();
  const role = sessionProfile?.profile.app_role;
  const visibleNav = navItems.filter((item) => !item.adminOnly || canSeeAdminLinks(role));

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand__mark" aria-hidden="true">
            O
          </div>
          <div className="brand__copy">
            <Badge tone="accent">{appConfig.companyName}</Badge>
            <h1>{appConfig.appName}</h1>
            <p>Corporate parking workspace</p>
          </div>
        </div>

        <div className="sidebar__note">
          <span className="sidebar__note-label">Secure access</span>
          <strong>@{appConfig.companyDomain}</strong>
          <p>Google OAuth only · AM / PM reservations · Audit-ready releases</p>
        </div>

        <nav className="nav">
          {visibleNav.map((item) => (
            <NavLink key={item.to} className={({ isActive }) => `nav__link ${isActive ? "nav__link--active" : ""}`.trim()} to={item.to}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar__footer">
          {sessionProfile ? (
            <>
              <div className="profile-chip">
                <strong>{sessionProfile.profile.full_name}</strong>
                <span>{sessionProfile.profile.email}</span>
                <Badge tone="info">{sessionProfile.profile.app_role}</Badge>
              </div>
              <Button variant="secondary" onClick={() => void signOut()}>
                Sign out
              </Button>
            </>
          ) : (
            <LinkButton to="/login">Login</LinkButton>
          )}
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar topbar--orion">
          <div className="topbar__copy">
            <p className="topbar__eyebrow">Orion workspace</p>
            <h2>{location.pathname.includes("/admin") ? "Admin surface" : "Employee surface"}</h2>
            <p className="topbar__description">
              Reservations AM/PM, inventory control and Google Chat release flows in company local time.
            </p>
          </div>
          <div className="topbar__meta">
            {sessionProfile ? (
              <div className="topbar__identity">
                <span className="topbar__identity-label">Signed in as</span>
                <strong>{sessionProfile.profile.email}</strong>
              </div>
            ) : (
              <Badge tone="warning">Guest</Badge>
            )}
            <Button className="topbar__contact" onClick={() => window.open("https://orion.global", "_blank", "noopener,noreferrer")}>
              Contacto
            </Button>
          </div>
        </header>

        <section className="workspace-banner card">
          <div className="workspace-banner__content">
            <span className="workspace-banner__label">Corporate parking operations</span>
            <strong>One login, one inventory, one workflow.</strong>
            <p>
              Orion-grade visibility for reservations, check-ins, releases and admin controls without the spreadsheet
              chaos.
            </p>
          </div>
          <div className="workspace-banner__chips">
            <Badge tone="accent">Google Workspace</Badge>
            <Badge tone="info">AM / PM blocks</Badge>
            <Badge tone="neutral">Audit trail</Badge>
          </div>
        </section>

        <Outlet />
      </main>
    </div>
  );
}
