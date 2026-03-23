# Dashpark-ai

Internal parking management app for corporate reservations.

## Frontend stack

- React + Vite + TypeScript
- React Router
- TanStack Query
- Supabase JS

## Quick start

1. Copy `.env.example` to `.env`.
2. Set the Supabase and company values.
3. Install dependencies.
4. Run the app with `npm run dev`.

> This repo is intentionally set up without a build step run by the assistant.

## Mock mode

If `VITE_AUTH_MODE=mock` or Supabase credentials are missing, the app boots with a local demo data layer so the UI can be explored before the backend is wired.

## Real auth mode

Set these values for the production-like flow:

- `VITE_AUTH_MODE=supabase`
- `VITE_COMPANY_DOMAIN=orion.global`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

The login flow is Google OAuth only. After sign-in, the app rejects any email that does not end in `@orion.global`.

## Expected backend contracts

The frontend is prepared for these Supabase contracts:

- Auth:
  - Google OAuth sign-in via Supabase Auth only
  - corporate access restricted to `@orion.global`
  - profile lookup from `profiles.id` using the signed-in Auth user id
- RPC / server operations:
  - `get_availability(p_dates date[] default null)` returns an availability rowset, which the frontend normalizes into board state
  - `create_reservation(p_reservation_date date, p_spot_id uuid, p_blocks time_block[])`
  - `cancel_reservation(p_reservation_ids uuid[])`
  - `checkin_reservation(p_reservation_id uuid)`
  - `release_from_chat(p_user_id uuid, p_reservation_date date, p_spot_id uuid, p_action chat_release_action)`
  - `expire_unchecked_blocks(p_block time_block, p_cutoff_ts timestamptz)`
  - `admin_update_parking_spot(p_spot_id uuid, p_spot_number text, p_floor text, p_notes text, p_spot_type spot_type, p_is_active boolean, p_reserved_for_user_id uuid)`
  - `admin_assign_or_release(p_spot_id uuid, p_reserved_for_user_id uuid)`
- Table shape assumptions:
  - `reservations.checked_in_at`
  - `reservations.released_at`
  - `reservations.expired_at`
  - `reservations.cancelled_at`
  - `reservations.admin_released_at`
  - `reservations.metadata`

## Routes

- `/login`
- `/app/board`
- `/app/reservations`
- `/app/admin/inventory`
- `/app/admin/dashboard`

## Backend implementation

The Core MVP backend now lives under `supabase/` and includes:

- Schema, enums, constraints, indexes, helpers and business-time functions
- RPCs for availability, reservation lifecycle, check-in, chat release, expiration and admin inventory management
- RLS policies aligned to `employee`, `admin` and `secretary`
- Thin Edge Function wrappers for the main server operations and Chat hooks

### Runtime notes

- Business timezone: `America/Santiago`
- Operational blocks: AM 09:00-13:00 and PM 14:00-18:00
- Backend `system_settings` is key/value based; corporate access should be enforced via the `company_email_domain` key
- Shared Google Chat broadcast space webhook lives in `public.system_settings.chat_shared_space_webhook_url`
- For local Edge Function development, `CHAT_SHARED_SPACE_WEBHOOK_URL` can override the stored setting
- The Chat sender is wired as a backend stub/HTTP notifier for now; outbound transport can be attached without changing the RPC contract
- The frontend keeps a mock fallback for local exploration when Supabase credentials are missing or the RPC layer is unavailable
