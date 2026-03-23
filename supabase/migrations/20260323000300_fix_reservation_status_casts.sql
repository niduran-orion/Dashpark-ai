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
       set status = case
                     when v_is_admin then 'admin_released'::public.reservation_status
                     else 'cancelled'::public.reservation_status
                    end,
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
     set status = 'checked_in'::public.reservation_status,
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
       set status = 'released_by_user'::public.reservation_status,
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
       set status = 'expired_no_checkin'::public.reservation_status,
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
