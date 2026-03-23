create or replace function public.admin_update_parking_spot(
  p_spot_id uuid default null,
  p_spot_number text default null,
  p_floor text default null,
  p_notes text default null,
  p_spot_type public.spot_type default 'general',
  p_is_active boolean default true,
  p_reserved_for_user_id uuid default null
)
returns public.parking_spots
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_spot public.parking_spots;
  v_result public.parking_spots;
begin
  v_profile := public.require_admin_like_profile();

  if p_spot_type = 'exclusive' and p_reserved_for_user_id is null then
    raise exception 'exclusive_spots_require_reserved_for_user_id' using errcode = 'P0001';
  end if;

  if p_spot_type <> 'exclusive' and p_reserved_for_user_id is not null then
    raise exception 'general_and_inactive_spots_must_not_have_reserved_for_user_id' using errcode = 'P0001';
  end if;

  if p_spot_type = 'inactive' and p_is_active then
    raise exception 'inactive_spots_must_be_deactivated' using errcode = 'P0001';
  end if;

  if p_spot_id is null then
    insert into public.parking_spots (
      spot_number,
      floor,
      notes,
      spot_type,
      is_active,
      reserved_for_user_id
    ) values (
      p_spot_number,
      p_floor,
      p_notes,
      p_spot_type,
      p_is_active,
      p_reserved_for_user_id
    ) returning * into v_result;
  else
    select *
      into v_spot
      from public.parking_spots
     where id = p_spot_id
     for update;

    if not found then
      raise exception 'parking_spot_not_found' using errcode = 'P0001';
    end if;

    if v_spot.spot_type = 'general'
       and (
         p_spot_type in ('exclusive', 'inactive')
         or p_is_active = false
       ) then
      if exists (
        select 1
          from public.reservations r
         where r.spot_id = p_spot_id
           and r.status in ('reserved', 'checked_in')
           and r.reservation_date >= public.company_today()
      ) then
        raise exception 'cannot_reclassify_general_spot_with_future_active_reservations' using errcode = 'P0001';
      end if;
    end if;

    update public.parking_spots
       set spot_number = p_spot_number,
           floor = p_floor,
           notes = p_notes,
           spot_type = p_spot_type,
           is_active = p_is_active,
           reserved_for_user_id = p_reserved_for_user_id
     where id = p_spot_id
     returning * into v_result;
  end if;

  perform public.write_audit_log(
    'admin_update_parking_spot',
    'parking_spot',
    v_result.id,
    jsonb_build_object(
      'spot_number', v_result.spot_number,
      'spot_type', v_result.spot_type,
      'is_active', v_result.is_active,
      'reserved_for_user_id', v_result.reserved_for_user_id,
      'actor_user_id', v_profile.id
    ),
    v_profile.id
  );

  return v_result;
end;
$$;

create or replace function public.admin_assign_or_release(
  p_spot_id uuid,
  p_reserved_for_user_id uuid default null
)
returns public.parking_spots
language plpgsql
security definer
set search_path = public
as $$
declare
  v_spot public.parking_spots;
begin
  select *
    into v_spot
    from public.parking_spots
   where id = p_spot_id;

  if not found then
    raise exception 'parking_spot_not_found' using errcode = 'P0001';
  end if;

  return public.admin_update_parking_spot(
    p_spot_id := p_spot_id,
    p_spot_number := v_spot.spot_number,
    p_floor := v_spot.floor,
    p_notes := v_spot.notes,
    p_spot_type := case when p_reserved_for_user_id is null then 'general' else 'exclusive' end,
    p_is_active := true,
    p_reserved_for_user_id := p_reserved_for_user_id
  );
end;
$$;

alter table public.system_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.parking_spots enable row level security;
alter table public.reservations enable row level security;
alter table public.audit_logs enable row level security;

create trigger touch_system_settings_updated_at
  before update on public.system_settings
  for each row execute function public.touch_updated_at();

create trigger touch_profiles_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

create trigger touch_parking_spots_updated_at
  before update on public.parking_spots
  for each row execute function public.touch_updated_at();

create trigger touch_reservations_updated_at
  before update on public.reservations
  for each row execute function public.touch_updated_at();

create policy "system_settings_admin_select"
  on public.system_settings
  for select
  to authenticated
  using (public.is_admin_like());

create policy "profiles_self_or_admin_select"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id or public.is_admin_like());

create policy "parking_spots_general_or_admin_select"
  on public.parking_spots
  for select
  to authenticated
  using (
    public.is_admin_like()
    or (is_active = true and spot_type = 'general')
  );

create policy "reservations_self_or_admin_select"
  on public.reservations
  for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin_like());

create policy "audit_logs_admin_select"
  on public.audit_logs
  for select
  to authenticated
  using (public.is_admin_like());

grant usage on schema public to authenticated, service_role, supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
grant execute on function public.get_availability(date[]) to authenticated, service_role;
grant execute on function public.create_reservation(date, uuid, public.time_block[]) to authenticated, service_role;
grant execute on function public.cancel_reservation(uuid[]) to authenticated, service_role;
grant execute on function public.checkin_reservation(uuid) to authenticated, service_role;
grant execute on function public.release_from_chat(uuid, date, uuid, public.chat_release_action) to authenticated, service_role;
grant execute on function public.expire_unchecked_blocks(public.time_block, timestamptz) to service_role;
grant execute on function public.admin_update_parking_spot(uuid, text, text, text, public.spot_type, boolean, uuid) to authenticated, service_role;
grant execute on function public.admin_assign_or_release(uuid, uuid) to authenticated, service_role;
grant execute on function public.write_audit_log(text, text, uuid, jsonb, uuid) to authenticated, service_role;

revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;

insert into public.system_settings (key, value, description)
values
  ('company_timezone', to_jsonb('America/Santiago'::text), 'Company timezone used for booking, check-in and expiration windows'),
  ('booking_horizon_business_days', to_jsonb(2), 'Future business days visible on the board in addition to today'),
  ('chat_reminder_time', to_jsonb('20:00:00'::text), 'Local reminder time for the daily next-day DM'),
  ('checkin_am_cutoff_time', to_jsonb('10:00:00'::text), 'AM check-in cutoff in company local time'),
  ('checkin_pm_start_time', to_jsonb('12:00:00'::text), 'PM check-in start in company local time'),
  ('checkin_pm_cutoff_time', to_jsonb('15:00:00'::text), 'PM check-in cutoff in company local time')
on conflict (key) do update
set value = excluded.value,
    description = excluded.description,
    updated_at = now();

comment on table public.profiles is 'Application profile and role data mirrored from Supabase Auth users.';
comment on table public.parking_spots is 'Parking inventory with general/exclusive classification and activation status.';
comment on table public.reservations is 'One row per AM/PM block reservation.';
comment on table public.system_settings is 'Key-value store for business rules and integrations.';
comment on table public.audit_logs is 'Immutable operational audit trail for reservation and inventory actions.';
