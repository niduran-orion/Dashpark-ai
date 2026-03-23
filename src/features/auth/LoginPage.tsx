import { Badge, Button, Card, InlineStack } from "@/components/ui";
import { appConfig } from "@/lib/config";
import { useAuth } from "@/features/auth/AuthProvider";

export function LoginPage() {
  const { signInWithGoogle, signInAsDemo, isMockMode, accessBlockedReason } = useAuth();

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <Card className="auth-card auth-card--orion">
          <div className="auth-copy">
            <Badge tone="accent">{appConfig.companyName} workspace</Badge>
            <p className="auth-eyebrow">Dashpark-ai</p>
            <h1>Parking ops internas con look corporativo y control real.</h1>
            <p className="auth-lead">
              Reservas AM/PM, inventario y liberaciones para la operación diaria, con acceso exclusivo para
              cuentas de <strong>@{appConfig.companyDomain}</strong>.
            </p>

            <div className="auth-actions">
              <Button className="btn--login-primary" onClick={() => void signInWithGoogle()}>
                Continuar con Google Workspace
              </Button>
              <p className="muted">
                Acceso corporativo verificado por Supabase. No hay login manual ni cuentas externas.
              </p>
            </div>

            {isMockMode ? (
              <div className="auth-demo">
                <h2>Acceso demo</h2>
                <p className="muted">Útil para revisar la UI antes de conectar el backend real.</p>
                <InlineStack>
                  <Button variant="secondary" onClick={() => void signInAsDemo("employee")}>
                    Entrar como employee
                  </Button>
                  <Button variant="secondary" onClick={() => void signInAsDemo("secretary")}>
                    Entrar como secretary
                  </Button>
                  <Button variant="secondary" onClick={() => void signInAsDemo("admin")}>
                    Entrar como admin
                  </Button>
                </InlineStack>
              </div>
            ) : null}

            {accessBlockedReason ? <div className="banner banner--danger">{accessBlockedReason}</div> : null}
          </div>

          <aside className="auth-visual" aria-label="Orion corporate workspace overview">
            <div className="auth-visual__panel">
              <div className="auth-visual__topline">
                <Badge tone="info">Secure access</Badge>
                <Badge tone="neutral">@{appConfig.companyDomain}</Badge>
              </div>
              <h2>Un solo login. Una sola fuente de verdad.</h2>
              <p>
                Orion-style operations for daily parking workflows: clear rules, strong hierarchy and fast internal
                decision making.
              </p>

              <div className="auth-visual__list">
                <div>
                  <span className="auth-visual__list-label">Bookings</span>
                  <strong>AM / PM blocks</strong>
                </div>
                <div>
                  <span className="auth-visual__list-label">Access</span>
                  <strong>Google OAuth only</strong>
                </div>
                <div>
                  <span className="auth-visual__list-label">Audit</span>
                  <strong>Tracked and visible</strong>
                </div>
              </div>

              <div className="auth-visual__grid">
                <div className="auth-mini-card auth-mini-card--wide">
                  <span>Today</span>
                  <strong>Fast reservations</strong>
                  <p>Today + next 2 business days within the company timezone.</p>
                </div>
                <div className="auth-mini-card">
                  <span>Chat</span>
                  <strong>DM confirmations</strong>
                </div>
                <div className="auth-mini-card">
                  <span>Ops</span>
                  <strong>Inventory control</strong>
                </div>
              </div>
            </div>
          </aside>
        </Card>
      </div>
    </div>
  );
}
