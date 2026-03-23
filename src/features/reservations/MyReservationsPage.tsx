import { Badge, Button, Card, EmptyState, SectionTitle } from "@/components/ui";
import { useCancelReservation, useCheckinReservation, useMyReservations } from "@/features/reservations/reservationHooks";
import { formatLongDate, getReadableTimeBlockWindow, getTodayInTimeZone, isCheckinWindowOpen, isSameOrAfter } from "@/lib/time";
import { useState } from "react";

export function MyReservationsPage() {
  const reservationsQuery = useMyReservations();
  const cancelReservation = useCancelReservation();
  const checkinReservation = useCheckinReservation();
  const [statusMessage, setStatusMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const reservations = reservationsQuery.data ?? [];

  const handleCancel = async (reservationId: string) => {
    try {
      setStatusMessage(null);
      await cancelReservation.mutateAsync([reservationId]);
      await reservationsQuery.refetch();
      setStatusMessage({ tone: "success", text: "Reserva cancelada correctamente." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "No pudimos cancelar la reserva.";
      setStatusMessage({ tone: "error", text: message });
    }
  };

  const handleCheckin = async (reservationId: string) => {
    try {
      setStatusMessage(null);
      await checkinReservation.mutateAsync(reservationId);
      await reservationsQuery.refetch();
      setStatusMessage({ tone: "success", text: "Check-in confirmado." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "No pudimos completar el check-in.";
      setStatusMessage({ tone: "error", text: message });
    }
  };

  return (
    <div className="page-stack">
      <SectionTitle
        eyebrow="My reservations"
        title="Tus reservas activas, liberaciones y estados"
        description="Bloques operativos: AM 09:00-13:00 y PM 14:00-18:00."
      />

      {statusMessage ? <div className={`reservation-feedback reservation-feedback--${statusMessage.tone}`}>{statusMessage.text}</div> : null}

      {reservationsQuery.isLoading ? <div className="page-state">Loading your reservations...</div> : null}

      {reservations.length === 0 && !reservationsQuery.isLoading ? (
        <EmptyState
          title="Todavia no tenes reservas"
          description="Volve al board para reservar un puesto general dentro del horizonte permitido."
        />
      ) : (
        <div className="stack">
          {reservations.map((reservation) => {
            const canCancel = reservation.status === "reserved" && isSameOrAfter(reservation.reservation_date, getTodayInTimeZone());
            const canCheckin = reservation.status === "reserved" && isCheckinWindowOpen(reservation.reservation_date, reservation.time_block);

            return (
              <Card
                key={reservation.id}
                title={`${formatLongDate(reservation.reservation_date)} · ${reservation.time_block}`}
                subtitle={`Bloque ${getReadableTimeBlockWindow(reservation.time_block)} · Reserva ${reservation.id.slice(0, 8)}`}
                action={
                  <Badge tone={reservation.status === "reserved" ? "warning" : reservation.status === "checked_in" ? "info" : "neutral"}>
                    {reservation.status}
                  </Badge>
                }
              >
                <div className="reservation-row">
                  <div>
                    <strong>{reservation.spot_id}</strong>
                    <p className="muted">Status: {reservation.status}</p>
                  </div>
                  <div className="reservation-row__actions">
                    {canCancel ? (
                      <Button variant="danger" disabled={cancelReservation.isPending} onClick={() => void handleCancel(reservation.id)} type="button">
                        {cancelReservation.isPending ? "Cancelando..." : "Cancelar"}
                      </Button>
                    ) : null}
                    {canCheckin ? (
                      <Button variant="secondary" disabled={checkinReservation.isPending} onClick={() => void handleCheckin(reservation.id)} type="button">
                        {checkinReservation.isPending ? "Procesando..." : "Check-in"}
                      </Button>
                    ) : null}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
