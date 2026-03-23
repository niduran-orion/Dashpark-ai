import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, EmptyState, InlineStack, Select, SectionTitle, StatCard } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthProvider";
import { useAvailability, useCreateReservation } from "@/features/reservations/reservationHooks";
import { appConfig } from "@/lib/config";
import { type TimeBlock } from "@/lib/types";
import { formatDateLabel, formatLongDate, getBoardDates, getReadableTimeBlockWindow } from "@/lib/time";

type CellStatus = "available" | "reserved_by_me" | "reserved" | "checked_in" | "released" | "expired";

const statusTone: Record<CellStatus, Parameters<typeof Badge>[0]["tone"]> = {
  available: "success",
  reserved_by_me: "accent",
  reserved: "warning",
  checked_in: "info",
  released: "neutral",
  expired: "danger",
};

export function ReservationBoardPage() {
  const { sessionProfile } = useAuth();
  const dates = useMemo(() => getBoardDates(3), []);
  const availabilityQuery = useAvailability(dates);
  const createReservation = useCreateReservation();
  const [message, setMessage] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(dates[0] ?? "");
  const [selectedSpotId, setSelectedSpotId] = useState("");
  const [selectedBlocks, setSelectedBlocks] = useState<TimeBlock[]>(["AM"]);

  const snapshot = availabilityQuery.data;
  const generalActiveSpots = useMemo(
    () =>
      (snapshot?.spots ?? [])
        .filter((spot) => spot.spot_type === "general" && spot.is_active)
        .sort((a, b) => a.spot_number.localeCompare(b.spot_number)),
    [snapshot?.spots],
  );

  const spotById = useMemo(() => new Map((snapshot?.spots ?? []).map((spot) => [spot.id, spot])), [snapshot?.spots]);

  useEffect(() => {
    if (!selectedSpotId && generalActiveSpots[0]) {
      setSelectedSpotId(generalActiveSpots[0].id);
    }
    if (!selectedDate && dates[0]) {
      setSelectedDate(dates[0]);
    }
  }, [dates, generalActiveSpots, selectedDate, selectedSpotId]);

  const boardRows = useMemo(() => {
    const currentUserId = sessionProfile?.profile.id ?? null;
    return generalActiveSpots.map((spot) => ({
      spot,
      cells: dates.flatMap((date) =>
        (["AM", "PM"] as TimeBlock[]).map((block) => {
          const reservation = snapshot?.reservations.find(
            (item) =>
              item.spot_id === spot.id &&
              item.reservation_date === date &&
              item.time_block === block,
          );

          let status: CellStatus = "available";
          if (reservation) {
            if (reservation.status === "checked_in") {
              status = "checked_in";
            } else if (reservation.status === "released_by_user" || reservation.status === "admin_released") {
              status = "released";
            } else if (reservation.status === "expired_no_checkin") {
              status = "expired";
            } else if (reservation.status === "cancelled") {
              status = "available";
            } else if (reservation.user_id === currentUserId) {
              status = "reserved_by_me";
            } else {
              status = "reserved";
            }
          }

          return {
            date,
            block,
            status,
            reservation,
          };
        }),
      ),
    }));
  }, [dates, generalActiveSpots, sessionProfile?.profile.id, snapshot?.reservations]);

  const handleReserve = async (spotId: string, date: string, blocks: TimeBlock[]) => {
    setMessage(null);
    try {
      await createReservation.mutateAsync({ reservationDate: date, spotId, blocks });
      setMessage(`Reserva creada para ${spotById.get(spotId)?.spot_number ?? "el puesto"} el ${formatLongDate(date)}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo crear la reserva.");
    }
  };

  const boardEmpty = !availabilityQuery.isLoading && generalActiveSpots.length === 0;

  return (
    <div className="page-stack">
      <SectionTitle
        eyebrow="Reservation board"
        title="Reservá un puesto general, por bloque, dentro del horizonte permitido"
        description={`Mostrando ${dates.map((date) => formatDateLabel(date)).join(" / ")}. Bloques operativos: AM 09:00-13:00 y PM 14:00-18:00. Zona horaria de negocio: ${appConfig.timeZone}.`}
      />

      <div className="stats-grid">
        <StatCard label="Horizon" value={dates.length} hint="Today + next 2 business days" />
        <StatCard label="Spot type" value="General" hint="Active public inventory only" />
        <StatCard label="Timezone" value={appConfig.timeZone} hint="All booking rules use company local time" />
        <StatCard label="Blocks" value="AM / PM" hint="AM 09:00-13:00 / PM 14:00-18:00" />
      </div>

      <Card title="Quick reserve" subtitle="Use this form to reserve one or two blocks atomically. AM 09:00-13:00, PM 14:00-18:00.">
        <div className="form-grid form-grid--board">
          <Select label="Fecha" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)}>
            {dates.map((date) => (
              <option key={date} value={date}>
                {formatLongDate(date)}
              </option>
            ))}
          </Select>

          <Select label="Puesto" value={selectedSpotId} onChange={(event) => setSelectedSpotId(event.target.value)}>
            {generalActiveSpots.map((spot) => (
              <option key={spot.id} value={spot.id}>
                {spot.spot_number} · Piso {spot.floor ?? "N/A"}
              </option>
            ))}
          </Select>

          <div className="field">
            <span className="field__label">Bloques</span>
            <InlineStack>
              {(["AM", "PM"] as TimeBlock[]).map((block) => (
                <label key={block} className="checkbox-chip">
                  <input
                    type="checkbox"
                    checked={selectedBlocks.includes(block)}
                    onChange={() =>
                      setSelectedBlocks((current) =>
                        current.includes(block) ? current.filter((item) => item !== block) : [...current, block],
                      )
                    }
                  />
                  {block} · {getReadableTimeBlockWindow(block)}
                </label>
              ))}
            </InlineStack>
            <span className="field__hint">“Reserve both” crea dos filas atómicamente.</span>
          </div>
        </div>

        <div className="form-actions">
          <Button
            disabled={!selectedSpotId || !selectedDate || selectedBlocks.length === 0 || createReservation.isPending}
            onClick={() => void handleReserve(selectedSpotId, selectedDate, selectedBlocks)}
          >
            {createReservation.isPending ? "Reservando..." : "Reservar"}
          </Button>
          <Button variant="secondary" onClick={() => setSelectedBlocks(["AM"])}>
            Reset blocks
          </Button>
        </div>

        {message ? <div className="banner">{message}</div> : null}
      </Card>

      <Card title="Reservation matrix" subtitle="Filtrado a puestos generales activos. Cada celda refleja el estado del bloque.">
        {availabilityQuery.isLoading ? <div className="page-state">Loading availability...</div> : null}
        {boardEmpty ? (
          <EmptyState
            title="No hay puestos generales activos"
            description="Cargá inventario desde el admin para que el board empiece a mostrar opciones."
          />
        ) : (
          <div className="board-table-wrap">
            <table className="board-table">
              <thead>
                <tr>
                  <th>Puesto</th>
                  <th>Piso</th>
                  {dates.flatMap((date) =>
                    (["AM", "PM"] as TimeBlock[]).map((block) => (
                      <th key={`${date}-${block}`}>
                        <div className="board-table__header">
                          <span>{formatDateLabel(date)}</span>
                          <strong>{block}</strong>
                        </div>
                      </th>
                    )),
                  )}
                </tr>
              </thead>
              <tbody>
                {boardRows.map(({ spot, cells }) => (
                  <tr key={spot.id}>
                    <td>
                      <strong>{spot.spot_number}</strong>
                      <div className="muted">{spot.notes ?? "—"}</div>
                    </td>
                    <td>{spot.floor ?? "—"}</td>
                    {cells.map((cell) => (
                      <td key={`${spot.id}-${cell.date}-${cell.block}`}>
                        <div className="board-cell">
                          <Badge tone={statusTone[cell.status]}>{cell.status.replace(/_/g, " ")}</Badge>
                          {cell.reservation && cell.status === "reserved_by_me" ? (
                            <span className="muted">Tu reserva</span>
                          ) : null}
                          {cell.status === "available" || cell.status === "released" || cell.status === "expired" ? (
                            <Button
                              variant="secondary"
                              disabled={createReservation.isPending}
                              onClick={() => void handleReserve(spot.id, cell.date, [cell.block])}
                            >
                              {cell.reservation?.status === "released_by_user" || cell.reservation?.status === "admin_released"
                                ? "Rebook"
                                : cell.reservation?.status === "expired_no_checkin"
                                  ? "Book again"
                                  : "Reservar"}
                            </Button>
                          ) : (
                            <span className="muted">
                              {cell.reservation?.status === "checked_in"
                                ? "Checked in"
                                : cell.reservation?.status === "expired_no_checkin"
                                  ? "Expired"
                                  : cell.reservation?.status === "released_by_user"
                                    ? "Released"
                                    : "Occupied"}
                            </span>
                          )}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
