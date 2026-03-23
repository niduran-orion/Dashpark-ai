import type {
  AdminAssignOrReleaseInput,
  AdminUpdateParkingSpotInput,
  AvailabilitySnapshot,
  AvailabilityRow,
  CancelReservationInput,
  CreateReservationInput,
  DashboardSnapshot,
  ParkingApi,
  ParkingSpot,
  Profile,
  ReleaseFromChatInput,
  Reservation,
  ReservationStatus,
  TimeBlock,
} from "@/lib/types";
import { appConfig } from "@/lib/config";
import { getCurrentMockProfileId, getMockDashboardSnapshot, getMockProfiles, getMockStateSnapshot, readMockState, updateMockState } from "@/lib/mockSeed";
import { getBoardDates, getTodayInTimeZone, hasSelectedBlocks, isAllowedBoardDate, isValidBusinessDate } from "@/lib/time";
import { getSupabaseClient } from "@/lib/supabase";

function createId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function isActiveReservationStatus(status: ReservationStatus): boolean {
  return status === "reserved" || status === "checked_in";
}

function isReleasedStatus(status: ReservationStatus): boolean {
  return status === "released_by_user" || status === "expired_no_checkin" || status === "cancelled" || status === "admin_released";
}

function isAvailabilityRowArray(value: unknown): value is AvailabilityRow[] {
  return Array.isArray(value);
}

function shouldFallbackToMock(): boolean {
  return appConfig.authMode !== "supabase";
}

function getCurrentProfile() {
  const profileId = getCurrentMockProfileId();
  if (!profileId) {
    return null;
  }

  return readMockState().profiles.find((profile) => profile.id === profileId) ?? null;
}

function ensureLoggedInProfile() {
  const profile = getCurrentProfile();
  if (!profile) {
    throw new Error("Debés iniciar sesión para continuar.");
  }
  return profile;
}

function ensureBusinessDate(date: string): void {
  if (!isValidBusinessDate(date)) {
    throw new Error("Solo se permiten días hábiles.");
  }
  if (!isAllowedBoardDate(date)) {
    throw new Error("La fecha está fuera del horizonte permitido.");
  }
}

function ensureSpotIsBookable(spot: ParkingSpot): void {
  if (spot.spot_type !== "general" || !spot.is_active) {
    throw new Error("Solo los puestos generales y activos se pueden reservar.");
  }
}

function ensureNoConflicts(state = readMockState(), input: CreateReservationInput, profileId: string): void {
  for (const block of input.blocks) {
    const spotConflict = state.reservations.find(
      (reservation) =>
        reservation.spot_id === input.spotId &&
        reservation.reservation_date === input.reservationDate &&
        reservation.time_block === block &&
        isActiveReservationStatus(reservation.status),
    );
    if (spotConflict) {
      throw new Error(`El puesto ya está reservado para ${block}.`);
    }

    const userConflict = state.reservations.find(
      (reservation) =>
        reservation.user_id === profileId &&
        reservation.reservation_date === input.reservationDate &&
        reservation.time_block === block &&
        isActiveReservationStatus(reservation.status),
    );
    if (userConflict) {
      throw new Error(`Ya tenés una reserva para ${block} en esa fecha.`);
    }
  }
}

function buildAvailabilitySnapshot(dates: string[]): AvailabilitySnapshot {
  return getMockStateSnapshot(dates.length ? dates : getBoardDates(3));
}

function sortReservations(reservations: Reservation[]): Reservation[] {
  return reservations.slice().sort((a, b) => {
    const byDate = `${a.reservation_date}${a.time_block}`.localeCompare(`${b.reservation_date}${b.time_block}`);
    if (byDate !== 0) {
      return byDate;
    }
    return a.created_at.localeCompare(b.created_at);
  });
}

function buildAvailabilitySnapshotFromRows(dates: string[], rows: AvailabilityRow[], reservations: Reservation[]): AvailabilitySnapshot {
  const spotsById = new Map<string, ParkingSpot>();

  for (const row of rows) {
    if (!spotsById.has(row.spot_id)) {
      spotsById.set(row.spot_id, {
        id: row.spot_id,
        spot_number: row.spot_number,
        floor: row.floor,
        notes: row.notes,
        spot_type: row.spot_type,
        is_active: row.spot_is_active,
        reserved_for_user_id: row.reserved_for_user_id,
      });
    }
  }

  return {
    dates,
    spots: [...spotsById.values()].sort((a, b) => a.spot_number.localeCompare(b.spot_number)),
    reservations: sortReservations(reservations),
  };
}

function updateReservationTimestamp(reservation: Reservation): Reservation {
  return {
    ...reservation,
    updated_at: nowIso(),
  };
}

class MockParkingApi implements ParkingApi {
  async getAvailability(dates: string[]): Promise<AvailabilitySnapshot> {
    return buildAvailabilitySnapshot(dates);
  }

  async listMyReservations(): Promise<Reservation[]> {
    const current = ensureLoggedInProfile();
    return readMockState()
      .reservations.filter((reservation) => reservation.user_id === current.id)
      .sort((a, b) => `${a.reservation_date}${a.time_block}`.localeCompare(`${b.reservation_date}${b.time_block}`));
  }

  async getProfiles(): Promise<Profile[]> {
    return getMockProfiles();
  }

  async createReservation(input: CreateReservationInput): Promise<Reservation[]> {
    const current = ensureLoggedInProfile();
    if (!hasSelectedBlocks(input.blocks)) {
      throw new Error("Seleccioná al menos un bloque AM o PM.");
    }
    ensureBusinessDate(input.reservationDate);

    const state = readMockState();
    const spot = state.parkingSpots.find((item) => item.id === input.spotId);
    if (!spot) {
      throw new Error("El puesto seleccionado no existe.");
    }
    ensureSpotIsBookable(spot);
    ensureNoConflicts(state, input, current.id);

    const createdReservations = input.blocks.map((block) => {
      const reservation: Reservation = {
        id: createId("reservation"),
        user_id: current.id,
        spot_id: input.spotId,
        reservation_date: input.reservationDate,
        time_block: block,
        status: "reserved",
        checked_in_at: null,
        released_at: null,
        expired_at: null,
        cancelled_at: null,
        admin_released_at: null,
        metadata: {},
        created_at: nowIso(),
        updated_at: nowIso(),
        chat_reminder_sent_at: null,
        source: "web",
      };
      return reservation;
    });

    updateMockState((previous) => ({
      ...previous,
      reservations: [...previous.reservations, ...createdReservations],
    }));

    return createdReservations;
  }

  async cancelReservation(input: CancelReservationInput): Promise<void> {
    const current = ensureLoggedInProfile();
    updateMockState((previous) => ({
      ...previous,
      reservations: previous.reservations.map((reservation) => {
        if (!input.reservationIds.includes(reservation.id)) {
          return reservation;
        }
        if (reservation.user_id !== current.id && current.app_role === "employee") {
          throw new Error("No podés cancelar reservas de otra persona.");
        }
        if (!isActiveReservationStatus(reservation.status)) {
          return reservation;
        }
        return updateReservationTimestamp({
          ...reservation,
          status: "cancelled",
          cancelled_at: nowIso(),
        });
      }),
    }));
  }

  async checkinReservation(reservationId: string): Promise<Reservation> {
    const current = ensureLoggedInProfile();
    const state = readMockState();
    const reservation = state.reservations.find((item) => item.id === reservationId);
    if (!reservation) {
      throw new Error("La reserva no existe.");
    }
    if (reservation.user_id !== current.id && current.app_role === "employee") {
      throw new Error("No podés hacer check-in sobre una reserva ajena.");
    }
    if (reservation.status !== "reserved") {
      throw new Error("La reserva no está disponible para check-in.");
    }

    const updated = updateReservationTimestamp({
      ...reservation,
      status: "checked_in",
      checked_in_at: nowIso(),
    });

    updateMockState((previous) => ({
      ...previous,
      reservations: previous.reservations.map((item) => (item.id === reservationId ? updated : item)),
    }));

    return updated;
  }

  async releaseFromChat(input: ReleaseFromChatInput): Promise<Reservation[]> {
    const state = readMockState();
    const targetReservations = state.reservations.filter(
      (reservation) =>
        reservation.user_id === input.user_id &&
        reservation.spot_id === input.spot_id &&
        reservation.reservation_date === input.reservation_date &&
        isActiveReservationStatus(reservation.status),
    );

    const blocksToRelease: TimeBlock[] =
      input.action === "release_all"
        ? ["AM", "PM"]
        : input.action === "release_am"
          ? ["AM"]
          : input.action === "release_pm"
            ? ["PM"]
            : [];

    const released = targetReservations.filter((reservation) => blocksToRelease.includes(reservation.time_block)).map((reservation) => ({
      ...reservation,
      status: "released_by_user" as const,
      released_at: nowIso(),
      updated_at: nowIso(),
    }));

    updateMockState((previous) => ({
      ...previous,
      reservations: previous.reservations.map((reservation) => {
        const next = released.find((item) => item.id === reservation.id);
        return next ?? reservation;
      }),
    }));

    return released;
  }

  async expireUncheckedBlocks(block: TimeBlock, cutoffTs: string): Promise<number> {
    const cutoff = new Date(cutoffTs);
    let expiredCount = 0;

    updateMockState((previous) => ({
      ...previous,
      reservations: previous.reservations.map((reservation) => {
        if (reservation.time_block !== block || reservation.status !== "reserved") {
          return reservation;
        }

        const reservationDateTime = new Date(`${reservation.reservation_date}T23:59:59.000Z`);
        if (reservationDateTime > cutoff) {
          return reservation;
        }

        expiredCount += 1;
        return updateReservationTimestamp({
          ...reservation,
          status: "expired_no_checkin",
          expired_at: nowIso(),
        });
      }),
    }));

    return expiredCount;
  }

  async getInventory(): Promise<ParkingSpot[]> {
    return readMockState().parkingSpots.slice().sort((a, b) => a.spot_number.localeCompare(b.spot_number));
  }

  async updateParkingSpot(input: AdminUpdateParkingSpotInput): Promise<ParkingSpot> {
    const current = ensureLoggedInProfile();
    if (current.app_role === "employee") {
      throw new Error("No tenés permisos para administrar inventario.");
    }

    const state = readMockState();
    const existing = input.id ? state.parkingSpots.find((spot) => spot.id === input.id) : null;

    if (existing) {
      if (state.parkingSpots.some((spot) => spot.id !== existing.id && spot.spot_number === input.spot_number)) {
        throw new Error("Ya existe un puesto con ese número.");
      }

      const futureReservationsExist = state.reservations.some(
        (reservation) =>
          reservation.spot_id === existing.id &&
          reservation.reservation_date >= getTodayInTimeZone() &&
          isActiveReservationStatus(reservation.status),
      );

      if (futureReservationsExist && existing.spot_type !== input.spot_type && input.spot_type !== "general") {
        throw new Error("No podés reclassificar un puesto con reservas activas futuras.");
      }

      if (input.spot_type === "exclusive" && !input.reserved_for_user_id) {
        throw new Error("Los puestos exclusivos requieren un responsable.");
      }
      if (input.spot_type === "general" && input.reserved_for_user_id) {
        throw new Error("Los puestos generales no pueden tener responsable asignado.");
      }

      const updated = {
        ...existing,
        spot_number: input.spot_number,
        floor: input.floor,
        notes: input.notes,
        spot_type: input.spot_type,
        is_active: input.is_active,
        reserved_for_user_id: input.reserved_for_user_id,
      };

      updateMockState((previous) => ({
        ...previous,
        parkingSpots: previous.parkingSpots.map((spot) => (spot.id === existing.id ? updated : spot)),
      }));

      return updated;
    }

    if (state.parkingSpots.some((spot) => spot.spot_number === input.spot_number)) {
      throw new Error("Ya existe un puesto con ese número.");
    }
    if (input.spot_type === "exclusive" && !input.reserved_for_user_id) {
      throw new Error("Los puestos exclusivos requieren un responsable.");
    }
    if (input.spot_type === "general" && input.reserved_for_user_id) {
      throw new Error("Los puestos generales no pueden tener responsable asignado.");
    }

    const created: ParkingSpot = {
      id: createId("spot"),
      spot_number: input.spot_number,
      floor: input.floor,
      notes: input.notes,
      spot_type: input.spot_type,
      is_active: input.is_active,
      reserved_for_user_id: input.reserved_for_user_id,
    };

    updateMockState((previous) => ({
      ...previous,
      parkingSpots: [...previous.parkingSpots, created],
    }));

    return created;
  }

  async assignOrRelease(input: AdminAssignOrReleaseInput): Promise<ParkingSpot> {
    const current = ensureLoggedInProfile();
    if (current.app_role === "employee") {
      throw new Error("No tenés permisos para administrar inventario.");
    }

    const state = readMockState();
    const spot = state.parkingSpots.find((item) => item.id === input.spot_id);
    if (!spot) {
      throw new Error("El puesto no existe.");
    }
    if (spot.spot_type !== "exclusive") {
      throw new Error("Solo los puestos exclusivos pueden asignarse o liberarse.");
    }

    const updated = {
      ...spot,
      reserved_for_user_id: input.reserved_for_user_id,
    };

    updateMockState((previous) => ({
      ...previous,
      parkingSpots: previous.parkingSpots.map((item) => (item.id === spot.id ? updated : item)),
    }));

    return updated;
  }

  async getDashboardSnapshot(date: string): Promise<DashboardSnapshot> {
    return getMockDashboardSnapshot(date);
  }
}

class SupabaseParkingApi implements ParkingApi {
  constructor(private readonly client: NonNullable<ReturnType<typeof getSupabaseClient>>) {}

  async getAvailability(dates: string[]): Promise<AvailabilitySnapshot> {
    const requestedDates = dates.length ? dates : getBoardDates(3);
    const [
      { data: availabilityData, error: availabilityError },
      { data: reservationsData, error: reservationsError },
    ] = await Promise.all([
      this.client.rpc("get_availability", { p_dates: requestedDates }),
      this.client.from("reservations").select("*").in("reservation_date", requestedDates),
    ]);

    if (availabilityError) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock availability", availabilityError);
        return getMockStateSnapshot(requestedDates);
      }
      throw availabilityError;
    }
    if (reservationsError) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock availability", reservationsError);
        return getMockStateSnapshot(requestedDates);
      }
      throw reservationsError;
    }

    if (isAvailabilityRowArray(availabilityData)) {
      return buildAvailabilitySnapshotFromRows(requestedDates, availabilityData, sortReservations((reservationsData ?? []) as Reservation[]));
    }

    if (availabilityData && typeof availabilityData === "object" && "dates" in availabilityData && "spots" in availabilityData && "reservations" in availabilityData) {
      return availabilityData as AvailabilitySnapshot;
    }

    if (shouldFallbackToMock()) {
      return getMockStateSnapshot(requestedDates);
    }

    throw new Error("Supabase returned an unexpected availability payload.");
  }

  async listMyReservations(): Promise<Reservation[]> {
    const { data: authData } = await this.client.auth.getUser();
    const authUserId = authData.user?.id;
    if (!authUserId) {
      return [];
    }

    const { data: profileData, error: profileError } = await this.client.from("profiles").select("id").eq("id", authUserId).maybeSingle();
    if (profileError) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock reservations", profileError);
        return new MockParkingApi().listMyReservations();
      }
      throw profileError;
    }

    const profileId = profileData?.id;
    if (!profileId) {
      return [];
    }

    const { data, error } = await this.client
      .from("reservations")
      .select("*")
      .eq("user_id", profileId)
      .order("reservation_date", { ascending: true })
      .order("time_block", { ascending: true });
    if (error) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock reservations", error);
        return new MockParkingApi().listMyReservations();
      }
      throw error;
    }
    return (data ?? []) as Reservation[];
  }

  async getProfiles(): Promise<Profile[]> {
    const { data, error } = await this.client.from("profiles").select("*").order("full_name", { ascending: true });
    if (error) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock profiles", error);
        return new MockParkingApi().getProfiles();
      }
      throw error;
    }
    return (data ?? []) as Profile[];
  }

  async createReservation(input: CreateReservationInput): Promise<Reservation[]> {
    const { data, error } = await this.client.rpc("create_reservation", {
      p_reservation_date: input.reservationDate,
      p_spot_id: input.spotId,
      p_blocks: input.blocks,
    });
    if (error) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock reservation create", error);
        return new MockParkingApi().createReservation(input);
      }
      throw error;
    }
    return (Array.isArray(data) ? data : []) as Reservation[];
  }

  async cancelReservation(input: CancelReservationInput): Promise<void> {
    const { error } = await this.client.rpc("cancel_reservation", { p_reservation_ids: input.reservationIds });
    if (error) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock reservation cancel", error);
        await new MockParkingApi().cancelReservation(input);
        return;
      }
      throw error;
    }
  }

  async checkinReservation(reservationId: string): Promise<Reservation> {
    const { data, error } = await this.client.rpc("checkin_reservation", { p_reservation_id: reservationId });
    if (error) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock check-in", error);
        return new MockParkingApi().checkinReservation(reservationId);
      }
      throw error;
    }
    return data as Reservation;
  }

  async releaseFromChat(input: ReleaseFromChatInput): Promise<Reservation[]> {
    const { data, error } = await this.client.rpc("release_from_chat", {
      p_user_id: input.user_id,
      p_reservation_date: input.reservation_date,
      p_spot_id: input.spot_id,
      p_action: input.action,
    });
    if (error) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock chat release", error);
        return new MockParkingApi().releaseFromChat(input);
      }
      throw error;
    }
    return (Array.isArray(data) ? data : []) as Reservation[];
  }

  async expireUncheckedBlocks(block: TimeBlock, cutoffTs: string): Promise<number> {
    const { data, error } = await this.client.rpc("expire_unchecked_blocks", { p_block: block, p_cutoff_ts: cutoffTs });
    if (error) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock expiration", error);
        return new MockParkingApi().expireUncheckedBlocks(block, cutoffTs);
      }
      throw error;
    }
    return typeof data === "number" ? data : Number(data ?? 0);
  }

  async getInventory(): Promise<ParkingSpot[]> {
    const { data, error } = await this.client.from("parking_spots").select("*").order("spot_number", { ascending: true });
    if (error) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock inventory", error);
        return new MockParkingApi().getInventory();
      }
      throw error;
    }
    return (data ?? []) as ParkingSpot[];
  }

  async updateParkingSpot(input: AdminUpdateParkingSpotInput): Promise<ParkingSpot> {
    const { data, error } = await this.client.rpc("admin_update_parking_spot", {
      p_spot_id: input.id ?? null,
      p_spot_number: input.spot_number,
      p_floor: input.floor,
      p_notes: input.notes,
      p_spot_type: input.spot_type,
      p_is_active: input.is_active,
      p_reserved_for_user_id: input.reserved_for_user_id,
    });
    if (error) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock inventory update", error);
        return new MockParkingApi().updateParkingSpot(input);
      }
      throw error;
    }
    return data as ParkingSpot;
  }

  async assignOrRelease(input: AdminAssignOrReleaseInput): Promise<ParkingSpot> {
    const { data, error } = await this.client.rpc("admin_assign_or_release", {
      p_spot_id: input.spot_id,
      p_reserved_for_user_id: input.reserved_for_user_id,
    });
    if (error) {
      if (shouldFallbackToMock()) {
        console.warn("Falling back to mock assign/release", error);
        return new MockParkingApi().assignOrRelease(input);
      }
      throw error;
    }
    return data as ParkingSpot;
  }

  async getDashboardSnapshot(date: string): Promise<DashboardSnapshot> {
    const [availability, inventory, reservationsResult] = await Promise.all([
      this.getAvailability([date]),
      this.getInventory(),
      this.client.from("reservations").select("*").eq("reservation_date", date).order("time_block", { ascending: true }),
    ]);

    const reservations = reservationsResult.data ?? [];

    const settings = {
      id: createId("settings"),
      company_name: appConfig.companyName,
      corporate_domain: appConfig.companyDomain,
      timezone: appConfig.timeZone,
      chat_space_id: appConfig.chatSpaceId || null,
      reminder_hour: 20,
      reminder_minute: 0,
    };

    return {
      date,
      total_spots: inventory.length,
      active_general_spots: inventory.filter((spot) => spot.spot_type === "general" && spot.is_active).length,
      active_exclusive_spots: inventory.filter((spot) => spot.spot_type === "exclusive" && spot.is_active).length,
      reserved_count: availability.reservations.filter((reservation) => reservation.status === "reserved" && reservation.reservation_date === date).length,
      checked_in_count: availability.reservations.filter((reservation) => reservation.status === "checked_in" && reservation.reservation_date === date).length,
      released_or_expired_count: availability.reservations.filter((reservation) => isReleasedStatus(reservation.status) && reservation.reservation_date === date).length,
      no_show_count: availability.reservations.filter((reservation) => reservation.status === "expired_no_checkin" && reservation.reservation_date === date).length,
      upcoming_reservations: sortReservations(reservations as Reservation[]).slice(0, 10),
      settings,
    };
  }
}

export function createParkingApi(): ParkingApi {
  const client = getSupabaseClient();
  if (client && appConfig.authMode === "supabase") {
    return new SupabaseParkingApi(client);
  }

  return new MockParkingApi();
}
