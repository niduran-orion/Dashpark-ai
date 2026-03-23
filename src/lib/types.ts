export const APP_ROLES = ["employee", "admin", "secretary"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const SPOT_TYPES = ["general", "exclusive", "inactive"] as const;
export type SpotType = (typeof SPOT_TYPES)[number];

export const TIME_BLOCKS = ["AM", "PM"] as const;
export type TimeBlock = (typeof TIME_BLOCKS)[number];

export const RESERVATION_STATUSES = [
  "reserved",
  "checked_in",
  "released_by_user",
  "expired_no_checkin",
  "cancelled",
  "admin_released",
] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  app_role: AppRole;
  domain_verified: boolean;
  is_active: boolean;
  chat_resource_name: string | null;
  last_login_at: string | null;
  activated_at: string | null;
  deactivated_at: string | null;
}

export interface ParkingSpot {
  id: string;
  spot_number: string;
  floor: string | null;
  notes: string | null;
  spot_type: SpotType;
  is_active: boolean;
  reserved_for_user_id: string | null;
}

export interface Reservation {
  id: string;
  user_id: string;
  spot_id: string;
  reservation_date: string;
  time_block: TimeBlock;
  status: ReservationStatus;
  checked_in_at: string | null;
  released_at: string | null;
  expired_at: string | null;
  cancelled_at: string | null;
  admin_released_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  chat_reminder_sent_at: string | null;
  source: "web" | "chat" | "admin" | "system";
}

export interface SystemSettings {
  id: string;
  company_name: string;
  corporate_domain: string;
  timezone: string;
  chat_space_id: string | null;
  reminder_hour: number;
  reminder_minute: number;
}

export interface AvailabilityCell {
  date: string;
  time_block: TimeBlock;
  spot_id: string;
  spot_number: string;
  status: "available" | "reserved_by_me" | "reserved" | "checked_in" | "released" | "expired";
  reservation_id: string | null;
  my_reservation_id: string | null;
  reserved_for_name: string | null;
  can_reserve: boolean;
  can_cancel: boolean;
}

export interface AvailabilitySnapshot {
  dates: string[];
  spots: ParkingSpot[];
  reservations: Reservation[];
}

export interface AvailabilityRow {
  reservation_date: string;
  time_block: TimeBlock;
  spot_id: string;
  spot_number: string;
  floor: string | null;
  notes: string | null;
  spot_type: SpotType;
  spot_is_active: boolean;
  reserved_for_user_id: string | null;
  reservation_id: string | null;
  reservation_user_id: string | null;
  reservation_user_name: string | null;
  reservation_user_email: string | null;
  reservation_status: ReservationStatus | null;
  availability_state: "available" | "reserved_by_me" | "reserved" | "checked_in";
  reserved_by_me: boolean;
  checked_in_at: string | null;
  chat_reminder_sent_at: string | null;
  released_at: string | null;
  expired_at: string | null;
}

export interface DashboardSnapshot {
  date: string;
  total_spots: number;
  active_general_spots: number;
  active_exclusive_spots: number;
  reserved_count: number;
  checked_in_count: number;
  released_or_expired_count: number;
  no_show_count: number;
  upcoming_reservations: Reservation[];
  settings: SystemSettings;
}

export interface CreateReservationInput {
  reservationDate: string;
  spotId: string;
  blocks: TimeBlock[];
}

export interface CancelReservationInput {
  reservationIds: string[];
}

export interface AdminUpdateParkingSpotInput {
  id?: string;
  spot_number: string;
  floor: string | null;
  notes: string | null;
  spot_type: SpotType;
  is_active: boolean;
  reserved_for_user_id: string | null;
}

export interface AdminAssignOrReleaseInput {
  spot_id: string;
  reserved_for_user_id: string | null;
}

export interface ReleaseFromChatInput {
  user_id: string;
  reservation_date: string;
  spot_id: string;
  action: "keep_all" | "release_am" | "release_pm" | "release_all";
}

export interface ParkingApi {
  getAvailability(dates: string[]): Promise<AvailabilitySnapshot>;
  listMyReservations(): Promise<Reservation[]>;
  getProfiles(): Promise<Profile[]>;
  createReservation(input: CreateReservationInput): Promise<Reservation[]>;
  cancelReservation(input: CancelReservationInput): Promise<void>;
  checkinReservation(reservationId: string): Promise<Reservation>;
  releaseFromChat(input: ReleaseFromChatInput): Promise<Reservation[]>;
  expireUncheckedBlocks(block: TimeBlock, cutoffTs: string): Promise<number>;
  getInventory(): Promise<ParkingSpot[]>;
  updateParkingSpot(input: AdminUpdateParkingSpotInput): Promise<ParkingSpot>;
  assignOrRelease(input: AdminAssignOrReleaseInput): Promise<ParkingSpot>;
  getDashboardSnapshot(date: string): Promise<DashboardSnapshot>;
}

export interface AuthSessionProfile {
  profile: Profile;
  access_mode: "mock" | "supabase";
}
