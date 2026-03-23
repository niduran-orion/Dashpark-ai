import { appConfig } from "@/lib/config";
import { readMockStorage, writeMockStorage } from "@/lib/mockStorage";
import {
  type AppRole,
  type AvailabilitySnapshot,
  type DashboardSnapshot,
  type ParkingSpot,
  type Profile,
  type Reservation,
  type ReservationStatus,
  type SystemSettings,
  type TimeBlock,
} from "@/lib/types";
import { getBoardDates } from "@/lib/time";

const STORAGE_KEY = "dashpark.mock-state";
const SESSION_KEY = "dashpark.mock-session";

interface MockState {
  profiles: Profile[];
  parkingSpots: ParkingSpot[];
  reservations: Reservation[];
  systemSettings: SystemSettings;
}

interface MockSessionState {
  profileId: string | null;
}

function id(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function createProfile(fullName: string, email: string, role: AppRole, isActive = true): Profile {
  return {
    id: id("profile"),
    full_name: fullName,
    email,
    app_role: role,
    domain_verified: true,
    is_active: isActive,
    chat_resource_name: null,
    last_login_at: null,
    activated_at: isActive ? nowIso() : null,
    deactivated_at: isActive ? null : nowIso(),
  };
}

function createSpot(
  spotNumber: string,
  spotType: ParkingSpot["spot_type"],
  options: Partial<ParkingSpot> = {},
): ParkingSpot {
  return {
    id: id("spot"),
    spot_number: spotNumber,
    floor: options.floor ?? "1",
    notes: options.notes ?? null,
    spot_type: spotType,
    is_active: options.is_active ?? true,
    reserved_for_user_id: options.reserved_for_user_id ?? null,
  };
}

function createReservation(
  userId: string,
  spotId: string,
  reservationDate: string,
  timeBlock: TimeBlock,
  status: ReservationStatus = "reserved",
  source: Reservation["source"] = "web",
): Reservation {
  const timestamp = nowIso();
  return {
    id: id("reservation"),
    user_id: userId,
    spot_id: spotId,
    reservation_date: reservationDate,
    time_block: timeBlock,
    status,
    checked_in_at: null,
    released_at: null,
    expired_at: null,
    cancelled_at: null,
    admin_released_at: null,
    metadata: {},
    created_at: timestamp,
    updated_at: timestamp,
    chat_reminder_sent_at: null,
    source,
  };
}

function seedState(): MockState {
  const profiles = [
    createProfile("Ana Pérez", "ana@company.cl", "employee"),
    createProfile("Sofía Torres", "sofia@company.cl", "secretary"),
    createProfile("Carla Rojas", "carla@company.cl", "admin"),
  ];

  const [employee, secretary, admin] = profiles;

  const parkingSpots = [
    createSpot("A-01", "general", { floor: "1" }),
    createSpot("A-02", "general", { floor: "1" }),
    createSpot("A-03", "general", { floor: "1" }),
    createSpot("B-01", "general", { floor: "2" }),
    createSpot("B-02", "general", { floor: "2" }),
    createSpot("C-01", "exclusive", { floor: "3", reserved_for_user_id: secretary.id, notes: "Secretary-only" }),
    createSpot("C-02", "exclusive", { floor: "3", reserved_for_user_id: admin.id, notes: "Admin-only" }),
    createSpot("Z-00", "inactive", { floor: "B1", is_active: false, notes: "Under maintenance" }),
  ];

  const [today, tomorrow, dayAfterTomorrow] = getBoardDates(3);

  const reservations = [
    createReservation(employee.id, parkingSpots[0].id, today, "AM"),
    createReservation(employee.id, parkingSpots[0].id, today, "PM"),
    createReservation(secretary.id, parkingSpots[1].id, tomorrow, "AM"),
    createReservation(admin.id, parkingSpots[3].id, dayAfterTomorrow, "PM"),
  ];

  return {
    profiles,
    parkingSpots,
    reservations,
    systemSettings: {
      id: id("settings"),
      company_name: appConfig.companyName,
      corporate_domain: appConfig.companyDomain,
      timezone: appConfig.timeZone,
      chat_space_id: appConfig.chatSpaceId || "spaces/demo-company-chat",
      reminder_hour: 20,
      reminder_minute: 0,
    },
  };
}

export function readMockState(): MockState {
  const existing = readMockStorage<MockState | null>(STORAGE_KEY, null);
  if (existing) {
    return existing;
  }

  const seeded = seedState();
  writeMockStorage(STORAGE_KEY, seeded);
  return seeded;
}

export function updateMockState(mutator: (state: MockState) => MockState): MockState {
  const current = readMockState();
  const next = mutator(current);
  writeMockStorage(STORAGE_KEY, next);
  return next;
}

export function readMockSession(): MockSessionState {
  return readMockStorage<MockSessionState>(SESSION_KEY, { profileId: null });
}

export function setMockSession(profileId: string | null): void {
  writeMockStorage(SESSION_KEY, { profileId });
}

export function clearMockSession(): void {
  writeMockStorage(SESSION_KEY, { profileId: null });
}

export function getMockCurrentProfile(): Profile | null {
  const session = readMockSession();
  if (!session.profileId) {
    return null;
  }

  return readMockState().profiles.find((profile) => profile.id === session.profileId) ?? null;
}

export function getMockStateSnapshot(dates: string[]): AvailabilitySnapshot {
  const state = readMockState();
  return {
    dates,
    spots: state.parkingSpots,
    reservations: state.reservations,
  };
}

export function getMockDashboardSnapshot(date: string): DashboardSnapshot {
  const state = readMockState();
  const visibleReservations = state.reservations.filter((reservation) => reservation.reservation_date === date);
  const activeGeneralSpots = state.parkingSpots.filter((spot) => spot.spot_type === "general" && spot.is_active);
  const activeExclusiveSpots = state.parkingSpots.filter((spot) => spot.spot_type === "exclusive" && spot.is_active);
  const reservedCount = visibleReservations.filter((reservation) => reservation.status === "reserved").length;
  const checkedInCount = visibleReservations.filter((reservation) => reservation.status === "checked_in").length;
  const releasedOrExpiredCount = visibleReservations.filter((reservation) =>
    ["released_by_user", "expired_no_checkin", "cancelled", "admin_released"].includes(reservation.status),
  ).length;

  return {
    date,
    total_spots: state.parkingSpots.length,
    active_general_spots: activeGeneralSpots.length,
    active_exclusive_spots: activeExclusiveSpots.length,
    reserved_count: reservedCount,
    checked_in_count: checkedInCount,
    released_or_expired_count: releasedOrExpiredCount,
    no_show_count: visibleReservations.filter((reservation) => reservation.status === "expired_no_checkin").length,
    upcoming_reservations: visibleReservations.slice(0, 10),
    settings: state.systemSettings,
  };
}

export function getMockProfiles(): Profile[] {
  return readMockState().profiles.slice().sort((a, b) => a.full_name.localeCompare(b.full_name));
}

export function getMockStateStorageKey(): string {
  return STORAGE_KEY;
}

export function getMockSessionStorageKey(): string {
  return SESSION_KEY;
}

export function buildMockAvailabilityStatus(
  state: MockState,
  date: string,
  spotId: string,
  timeBlock: TimeBlock,
  currentProfileId: string | null,
): {
  status: "available" | "reserved_by_me" | "reserved" | "checked_in" | "released" | "expired";
  reservation: Reservation | null;
  reservedByName: string | null;
} {
  const reservation = state.reservations.find(
    (item) =>
      item.spot_id === spotId &&
      item.reservation_date === date &&
      item.time_block === timeBlock &&
      !["cancelled", "released_by_user", "expired_no_checkin", "admin_released"].includes(item.status),
  );

  if (!reservation) {
    return { status: "available", reservation: null, reservedByName: null };
  }

  const profile = state.profiles.find((item) => item.id === reservation.user_id) ?? null;
  const reservedByMe = currentProfileId === reservation.user_id;

  if (reservation.status === "checked_in") {
    return { status: "checked_in", reservation, reservedByName: profile?.full_name ?? null };
  }

  if (reservedByMe) {
    return { status: "reserved_by_me", reservation, reservedByName: profile?.full_name ?? null };
  }

  if (reservation.status === "released_by_user" || reservation.status === "admin_released") {
    return { status: "released", reservation, reservedByName: profile?.full_name ?? null };
  }

  if (reservation.status === "expired_no_checkin") {
    return { status: "expired", reservation, reservedByName: profile?.full_name ?? null };
  }

  return { status: "reserved", reservation, reservedByName: profile?.full_name ?? null };
}

export function getCurrentMockProfileId(): string | null {
  return readMockSession().profileId;
}

export function setCurrentMockProfileId(profileId: string | null): void {
  setMockSession(profileId);
}
