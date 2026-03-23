import { useMemo, useState } from "react";
import { Badge, Card, EmptyState, SectionTitle, StatCard } from "@/components/ui";
import { useAdminDashboard } from "@/features/admin/adminHooks";
import { appConfig } from "@/lib/config";
import { formatLongDate, getTodayInTimeZone } from "@/lib/time";

export function AdminDashboardPage() {
  const [date, setDate] = useState(getTodayInTimeZone());
  const dashboardQuery = useAdminDashboard(date);
  const snapshot = dashboardQuery.data;

  const stats = useMemo(
    () => [
      { label: "Total spots", value: snapshot?.total_spots ?? 0, hint: "Inventory total" },
      { label: "General active", value: snapshot?.active_general_spots ?? 0, hint: "Board visible" },
      { label: "Exclusive active", value: snapshot?.active_exclusive_spots ?? 0, hint: "Private inventory" },
      { label: "Reserved", value: snapshot?.reserved_count ?? 0, hint: "For selected day" },
      { label: "Checked in", value: snapshot?.checked_in_count ?? 0, hint: "For selected day" },
      { label: "Expired/Released", value: snapshot?.released_or_expired_count ?? 0, hint: "Lifecycle control" },
    ],
    [snapshot],
  );

  return (
    <div className="page-stack">
      <SectionTitle
        eyebrow="Admin dashboard"
        title="Estado operativo del día"
        description={`Visión diaria con zona horaria ${appConfig.timeZone}.`}
      />

      <Card title="Dashboard date" subtitle="Conectado a reservas e inventario. El backend debería exponer todos los cambios en audit_logs.">
        <div className="form-grid form-grid--dashboard">
          <label className="field">
            <span className="field__label">Fecha</span>
            <input className="input" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <div className="dashboard-meta">
            <Badge tone="accent">{formatLongDate(date)}</Badge>
            <p className="muted">Google Chat reminder window: {snapshot?.settings.reminder_hour ?? 20}:00</p>
            <p className="muted">Shared space ID: {snapshot?.settings.chat_space_id ?? "—"}</p>
          </div>
        </div>
      </Card>

      <div className="stats-grid">
        {stats.map((stat) => (
          <StatCard key={stat.label} label={stat.label} value={stat.value} hint={stat.hint} />
        ))}
      </div>

      <Card title="System settings" subtitle="Valores críticos que el backend debe persistir en system_settings">
        {snapshot ? (
          <div className="settings-grid">
            <div>
              <span className="muted">Company</span>
              <strong>{snapshot.settings.company_name}</strong>
            </div>
            <div>
              <span className="muted">Corporate domain</span>
              <strong>{snapshot.settings.corporate_domain}</strong>
            </div>
            <div>
              <span className="muted">Timezone</span>
              <strong>{snapshot.settings.timezone}</strong>
            </div>
            <div>
              <span className="muted">Reminder</span>
              <strong>
                {snapshot.settings.reminder_hour.toString().padStart(2, "0")}:
                {snapshot.settings.reminder_minute.toString().padStart(2, "0")}
              </strong>
            </div>
          </div>
        ) : null}
      </Card>

      <Card title="Upcoming reservations" subtitle="Limitado al día seleccionado y sus próximos movimientos">
        {dashboardQuery.isLoading ? <div className="page-state">Loading dashboard...</div> : null}
        {snapshot && snapshot.upcoming_reservations.length > 0 ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Bloque</th>
                  <th>Spot</th>
                  <th>Status</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.upcoming_reservations.map((reservation) => (
                  <tr key={reservation.id}>
                    <td>{reservation.reservation_date}</td>
                    <td>{reservation.time_block}</td>
                    <td>{reservation.spot_id}</td>
                    <td>{reservation.status}</td>
                    <td>{reservation.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="Sin eventos para la fecha" description="Cuando el backend esté listo, acá se van a ver los movimientos del día." />
        )}
      </Card>
    </div>
  );
}
