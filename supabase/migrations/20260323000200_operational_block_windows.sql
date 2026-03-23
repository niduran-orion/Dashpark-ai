create or replace function public.setting_time(p_key text, p_default time default null)
returns time
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(public.setting_text(p_key, null), '')::time, p_default);
$$;

create or replace function public.block_am_start_time()
returns time
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.setting_time('block_am_start_time', time '09:00'), time '09:00');
$$;

create or replace function public.block_am_end_time()
returns time
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.setting_time('block_am_end_time', time '13:00'), time '13:00');
$$;

create or replace function public.block_pm_start_time()
returns time
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.setting_time('block_pm_start_time', time '14:00'), time '14:00');
$$;

create or replace function public.block_pm_end_time()
returns time
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.setting_time('block_pm_end_time', time '18:00'), time '18:00');
$$;

create or replace function public.checkin_reservation(p_reservation_id uuid)
returns public.reservations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_row public.reservations;
  v_now_local timestamp without time zone;
begin
  v_profile := public.require_active_profile();
  v_now_local := public.company_now();

  select *
    into v_row
    from public.reservations
   where id = p_reservation_id
   for update;

  if not found then
    raise exception 'reservation_not_found' using errcode = 'P0001';
  end if;

  if v_row.user_id <> v_profile.id and v_profile.app_role not in ('admin', 'secretary') then
    raise exception 'cannot_checkin_another_users_reservation' using errcode = '42501';
  end if;

  if v_row.status <> 'reserved' then
    raise exception 'only_reserved_reservations_can_be_checked_in' using errcode = 'P0001';
  end if;

  if v_row.reservation_date <> public.company_today() then
    raise exception 'checkin_only_allowed_on_reservation_date' using errcode = 'P0001';
  end if;

  if v_row.time_block = 'AM' and (v_now_local::time < public.block_am_start_time() or v_now_local::time > public.block_am_end_time()) then
    raise exception 'am_checkin_window_closed' using errcode = 'P0001';
  end if;

  if v_row.time_block = 'PM' and (v_now_local::time < public.block_pm_start_time() or v_now_local::time > public.block_pm_end_time()) then
    raise exception 'pm_checkin_window_closed' using errcode = 'P0001';
  end if;

  update public.reservations
     set status = 'checked_in',
         checked_in_at = now(),
         metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{checked_in_via}', to_jsonb('app'), true)
   where id = p_reservation_id
   returning * into v_row;

  perform public.write_audit_log(
    'checkin_reservation',
    'reservation',
    p_reservation_id,
    jsonb_build_object('user_id', v_profile.id),
    v_profile.id
  );

  return v_row;
end;
$$;

insert into public.system_settings (key, value, description)
values
  ('block_am_start_time', to_jsonb('09:00:00'::text), 'AM block start in company local time'),
  ('block_am_end_time', to_jsonb('13:00:00'::text), 'AM block end / check-in cutoff in company local time'),
  ('block_pm_start_time', to_jsonb('14:00:00'::text), 'PM block start in company local time'),
  ('block_pm_end_time', to_jsonb('18:00:00'::text), 'PM block end / check-in cutoff in company local time'),
  ('checkin_am_cutoff_time', to_jsonb('13:00:00'::text), 'AM block end / legacy check-in cutoff in company local time'),
  ('checkin_pm_start_time', to_jsonb('14:00:00'::text), 'PM block start / legacy check-in start in company local time'),
  ('checkin_pm_cutoff_time', to_jsonb('18:00:00'::text), 'PM block end / legacy check-in cutoff in company local time')
on conflict (key) do update
set value = excluded.value,
    description = excluded.description,
    updated_at = now();

comment on table public.reservations is 'One row per AM/PM block reservation. AM block runs 09:00-13:00 and PM block runs 14:00-18:00 in America/Santiago.';
