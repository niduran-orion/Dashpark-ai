create or replace function public.get_availability(p_dates date[] default null)
returns table (
  reservation_date date,
  time_block public.time_block,
  spot_id uuid,
  spot_number text,
  floor text,
  notes text,
  spot_type public.spot_type,
  spot_is_active boolean,
  reserved_for_user_id uuid,
  reservation_id uuid,
  reservation_user_id uuid,
  reservation_user_name text,
  reservation_user_email citext,
  reservation_status public.reservation_status,
  availability_state text,
  reserved_by_me boolean,
  checked_in_at timestamptz,
  chat_reminder_sent_at timestamptz,
  released_at timestamptz,
  expired_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_role public.app_role;
  v_dates date[];
begin
  v_profile := public.require_active_profile();
  v_role := coalesce(public.current_app_role(), v_profile.app_role);
  v_dates := coalesce(
    (select array_agg(distinct d order by d)
       from unnest(coalesce(p_dates, public.booking_window_dates())) as d
      where d = any(public.booking_window_dates())
        and public.is_business_day(d)),
    public.booking_window_dates()
  );

  return query
  with requested_dates as (
    select unnest(v_dates) as reservation_date
  ),
  spot_scope as (
    select s.*
      from public.parking_spots s
     where s.is_active = true
       and s.spot_type <> 'inactive'
       and (
         v_role in ('admin', 'secretary')
         or s.spot_type = 'general'
       )
  ),
  calendar as (
    select d.reservation_date, b.time_block, s.*
      from requested_dates d
      cross join (values ('AM'::public.time_block), ('PM'::public.time_block)) as b(time_block)
      cross join spot_scope s
  )
  select
    c.reservation_date,
    c.time_block,
    c.id as spot_id,
    c.spot_number,
    c.floor,
    c.notes,
    c.spot_type,
    c.is_active as spot_is_active,
    c.reserved_for_user_id,
    r.id as reservation_id,
    r.user_id as reservation_user_id,
    p.full_name as reservation_user_name,
    p.email as reservation_user_email,
    r.status as reservation_status,
    case
      when r.id is null then 'available'
      when r.status = 'checked_in' then 'checked_in'
      when r.user_id = v_profile.id then 'reserved_by_me'
      else 'reserved'
    end as availability_state,
    coalesce(r.user_id = v_profile.id, false) as reserved_by_me,
    r.checked_in_at,
    r.chat_reminder_sent_at,
    r.released_at,
    r.expired_at
  from calendar c
  left join lateral (
    select rr.*
      from public.reservations rr
     where rr.spot_id = c.id
       and rr.reservation_date = c.reservation_date
       and rr.time_block = c.time_block
       and rr.status in ('reserved', 'checked_in')
     order by case when rr.status = 'checked_in' then 0 else 1 end, rr.created_at asc
     limit 1
  ) r on true
  left join public.profiles p on p.id = r.user_id
  order by c.reservation_date, c.time_block, c.spot_number;
end;
$$;

create or replace function public.create_reservation(
  p_reservation_date date,
  p_spot_id uuid,
  p_blocks public.time_block[]
)
returns setof public.reservations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_spot public.parking_spots;
  v_block public.time_block;
  v_existing_count integer;
  v_inserted public.reservations;
begin
  v_profile := public.require_active_profile();

  if p_blocks is null or coalesce(array_length(p_blocks, 1), 0) = 0 then
    raise exception 'reservation_blocks_required' using errcode = 'P0001';
  end if;

  if not public.is_allowed_booking_date(p_reservation_date) then
    raise exception 'reservation_date_out_of_window' using errcode = 'P0001';
  end if;

  select *
    into v_spot
    from public.parking_spots
   where id = p_spot_id
   for update;

  if not found then
    raise exception 'parking_spot_not_found' using errcode = 'P0001';
  end if;

  if not v_spot.is_active or v_spot.spot_type <> 'general' then
    raise exception 'only_active_general_spots_are_bookable' using errcode = 'P0001';
  end if;

  if (select count(distinct block_value) from unnest(p_blocks) as block_value) <> array_length(p_blocks, 1) then
    raise exception 'duplicate_time_blocks_are_not_allowed' using errcode = 'P0001';
  end if;

  foreach v_block in array p_blocks loop
    select count(*)
      into v_existing_count
      from public.reservations r
     where r.reservation_date = p_reservation_date
       and r.time_block = v_block
       and r.status in ('reserved', 'checked_in')
       and (r.spot_id = p_spot_id or r.user_id = v_profile.id);

    if v_existing_count > 0 then
      raise exception 'reservation_conflict_for_block_%', v_block using errcode = 'P0001';
    end if;
  end loop;

  foreach v_block in array p_blocks loop
    insert into public.reservations (
      user_id,
      spot_id,
      reservation_date,
      time_block,
      status,
      metadata
    ) values (
      v_profile.id,
      p_spot_id,
      p_reservation_date,
      v_block,
      'reserved',
      jsonb_build_object('created_via', 'rpc:create_reservation')
    ) returning * into v_inserted;

    return next v_inserted;
  end loop;

  perform public.write_audit_log(
    'create_reservation',
    'reservation_batch',
    null,
    jsonb_build_object(
      'reservation_date', p_reservation_date,
      'spot_id', p_spot_id,
      'blocks', to_jsonb(p_blocks),
      'user_id', v_profile.id
    ),
    v_profile.id
  );

  return;
exception
  when unique_violation then
    raise exception 'reservation_conflict' using errcode = 'P0001';
end;
$$;

create or replace function public.cancel_reservation(p_reservation_ids uuid[])
returns setof public.reservations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_row public.reservations;
  v_is_admin boolean;
  v_changed public.reservations;
begin
  v_profile := public.require_active_profile();
  v_is_admin := v_profile.app_role in ('admin', 'secretary');

  if p_reservation_ids is null or coalesce(array_length(p_reservation_ids, 1), 0) = 0 then
    raise exception 'reservation_ids_required' using errcode = 'P0001';
  end if;

  for v_row in
    select *
      from public.reservations
     where id = any(p_reservation_ids)
     for update
  loop
    if not v_is_admin and v_row.user_id <> v_profile.id then
      raise exception 'cannot_cancel_another_users_reservation' using errcode = '42501';
    end if;

    if v_row.status <> 'reserved' then
      raise exception 'only_reserved_reservations_can_be_cancelled' using errcode = 'P0001';
    end if;

    update public.reservations
       set status = case when v_is_admin then 'admin_released' else 'cancelled' end,
           cancelled_at = case when v_is_admin then cancelled_at else now() end,
           admin_released_at = case when v_is_admin then now() else admin_released_at end,
           released_at = now(),
           metadata = jsonb_set(
             jsonb_set(coalesce(metadata, '{}'::jsonb), '{released_via}', to_jsonb(case when v_is_admin then 'admin' else 'user' end), true),
             '{cancel_reason}', to_jsonb(case when v_is_admin then 'admin_override' else 'user_cancel' end),
             true
           )
     where id = v_row.id
     returning * into v_changed;

    return next v_changed;
  end loop;

  perform public.write_audit_log(
    case when v_is_admin then 'admin_cancel_reservation' else 'cancel_reservation' end,
    'reservation_batch',
    null,
    jsonb_build_object('reservation_ids', to_jsonb(p_reservation_ids), 'user_id', v_profile.id),
    v_profile.id
  );

  return;
end;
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

  if v_row.time_block = 'AM' and v_now_local::time > time '10:00' then
    raise exception 'am_checkin_window_closed' using errcode = 'P0001';
  end if;

  if v_row.time_block = 'PM' and (v_now_local::time < time '12:00' or v_now_local::time > time '15:00') then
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

create or replace function public.release_from_chat(
  p_user_id uuid,
  p_reservation_date date,
  p_spot_id uuid,
  p_action public.chat_release_action
)
returns setof public.reservations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.reservations;
  v_changed_count integer := 0;
begin
  if p_action = 'keep_all' then
    perform public.write_audit_log(
      'chat_keep_all',
      'reservation_release_request',
      null,
      jsonb_build_object('user_id', p_user_id, 'reservation_date', p_reservation_date, 'spot_id', p_spot_id, 'action', p_action)
    );
    return;
  end if;

  if p_action not in ('release_am', 'release_pm', 'release_all') then
    raise exception 'invalid_chat_release_action' using errcode = 'P0001';
  end if;

  for v_row in
    select *
      from public.reservations
     where user_id = p_user_id
       and reservation_date = p_reservation_date
       and spot_id = p_spot_id
       and status = 'reserved'
       and (
         p_action = 'release_all'
         or (p_action = 'release_am' and time_block = 'AM')
         or (p_action = 'release_pm' and time_block = 'PM')
       )
     for update
  loop
    update public.reservations
       set status = 'released_by_user',
           released_at = now(),
           metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{released_via}', to_jsonb('chat'), true)
     where id = v_row.id
     returning * into v_row;

    v_changed_count := v_changed_count + 1;
    return next v_row;
  end loop;

  perform public.write_audit_log(
    'release_from_chat',
    'reservation_release_request',
    null,
    jsonb_build_object(
      'user_id', p_user_id,
      'reservation_date', p_reservation_date,
      'spot_id', p_spot_id,
      'action', p_action,
      'changed_count', v_changed_count
    )
  );

  return;
end;
$$;

create or replace function public.expire_unchecked_blocks(
  p_block public.time_block,
  p_cutoff_ts timestamptz
)
returns setof public.reservations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff_date date := (p_cutoff_ts at time zone public.company_timezone())::date;
  v_row public.reservations;
  v_changed_count integer := 0;
begin
  for v_row in
    update public.reservations
       set status = 'expired_no_checkin',
           expired_at = p_cutoff_ts,
           metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{expired_via}', to_jsonb('scheduler'), true)
     where reservation_date = v_cutoff_date
       and time_block = p_block
       and status = 'reserved'
     returning *
  loop
    v_changed_count := v_changed_count + 1;
    return next v_row;
  end loop;

  perform public.write_audit_log(
    'expire_unchecked_blocks',
    'reservation_batch',
    null,
    jsonb_build_object(
      'block', p_block,
      'cutoff_ts', p_cutoff_ts,
      'reservation_date', v_cutoff_date,
      'changed_count', v_changed_count
    )
  );

  return;
end;
$$;
