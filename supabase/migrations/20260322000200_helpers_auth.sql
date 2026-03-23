create or replace function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    nullif(auth.jwt() ->> 'app_role', '')::public.app_role,
    nullif(auth.jwt() ->> 'user_role', '')::public.app_role,
    (select p.app_role from public.profiles p where p.id = auth.uid())
  );
$$;

create or replace function public.is_admin_like()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_app_role() in ('admin', 'secretary'), false);
$$;

create or replace function public.is_allowed_corporate_email(p_email text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when coalesce(public.setting_text('company_email_domain', null), '') = '' then true
    when p_email is null then false
    else lower(split_part(p_email, '@', 2)) = lower(public.setting_text('company_email_domain', ''))
  end;
$$;

create or replace function public.require_active_profile()
returns public.profiles
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
begin
  if auth.uid() is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  select *
    into v_profile
    from public.profiles
   where id = auth.uid();

  if not found then
    raise exception 'profile_not_found' using errcode = 'P0001';
  end if;

  if not v_profile.is_active then
    raise exception 'profile_inactive' using errcode = 'P0001';
  end if;

  return v_profile;
end;
$$;

create or replace function public.require_admin_like_profile()
returns public.profiles
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
begin
  v_profile := public.require_active_profile();

  if v_profile.app_role not in ('admin', 'secretary') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;

  return v_profile;
end;
$$;

create or replace function public.write_audit_log(
  p_action text,
  p_entity_type text,
  p_entity_id uuid default null,
  p_details jsonb default '{}'::jsonb,
  p_actor_user_id uuid default auth.uid()
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (p_actor_user_id, p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
end;
$$;

create or replace function public.handle_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email citext;
  v_name text;
  v_allowed boolean;
begin
  if new.email is null then
    raise exception 'auth_user_missing_email' using errcode = 'P0001';
  end if;

  v_email := lower(new.email)::citext;
  v_name := coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1));
  v_allowed := public.is_allowed_corporate_email(new.email);

  insert into public.profiles (
    id,
    email,
    full_name,
    app_role,
    is_active,
    domain_verified,
    chat_resource_name,
    last_login_at,
    activated_at,
    updated_at
  ) values (
    new.id,
    v_email,
    v_name,
    'employee',
    v_allowed,
    v_allowed,
    null,
    now(),
    case when v_allowed then now() else null end,
    now()
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = coalesce(excluded.full_name, public.profiles.full_name),
    domain_verified = excluded.domain_verified,
    is_active = excluded.is_active,
    activated_at = case
      when excluded.is_active and public.profiles.activated_at is null then now()
      else public.profiles.activated_at
    end,
    updated_at = now();

  return new;
end;
$$;

create or replace function public.guard_parking_spot_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_future_active_reservations integer;
begin
  if new.spot_type = 'exclusive' and new.reserved_for_user_id is null then
    raise exception 'exclusive_spots_require_reserved_for_user_id' using errcode = 'P0001';
  end if;

  if new.spot_type <> 'exclusive' and new.reserved_for_user_id is not null then
    raise exception 'general_and_inactive_spots_must_not_have_reserved_for_user_id' using errcode = 'P0001';
  end if;

  if new.spot_type = 'inactive' and new.is_active then
    raise exception 'inactive_spots_must_be_deactivated' using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE'
     and old.spot_type = 'general'
     and (
       new.spot_type in ('exclusive', 'inactive')
       or new.is_active = false
     ) then
    select count(*)
      into v_future_active_reservations
      from public.reservations r
     where r.spot_id = new.id
       and r.status in ('reserved', 'checked_in')
       and r.reservation_date >= public.company_today();

    if v_future_active_reservations > 0 then
      raise exception 'cannot_reclassify_general_spot_with_future_active_reservations' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  claims jsonb;
  v_role public.app_role;
  v_user_id uuid := (event ->> 'user_id')::uuid;
  v_email text := coalesce(event -> 'claims' ->> 'email', event ->> 'email');
  v_allowed boolean := false;
begin
  if v_email is not null then
    v_allowed := public.is_allowed_corporate_email(v_email);
  end if;

  if v_user_id is not null and v_email is not null then
    insert into public.profiles (
      id,
      email,
      full_name,
      app_role,
      is_active,
      domain_verified,
      last_login_at,
      activated_at,
      updated_at
    ) values (
      v_user_id,
      lower(v_email)::citext,
      coalesce(event -> 'claims' ->> 'name', event -> 'claims' ->> 'full_name', split_part(v_email, '@', 1)),
      'employee',
      v_allowed,
      v_allowed,
      now(),
      case when v_allowed then now() else null end,
      now()
    )
    on conflict (id) do update set
      email = excluded.email,
      full_name = coalesce(excluded.full_name, public.profiles.full_name),
      is_active = excluded.is_active,
      domain_verified = excluded.domain_verified,
      last_login_at = now(),
      activated_at = case
        when excluded.is_active and public.profiles.activated_at is null then now()
        else public.profiles.activated_at
      end,
      deactivated_at = case
        when excluded.is_active then null
        else public.profiles.deactivated_at
      end,
      updated_at = now();
  end if;

  select app_role
    into v_role
    from public.profiles
   where id = v_user_id;

  claims := coalesce(event -> 'claims', '{}'::jsonb);

  if v_role is not null then
    claims := jsonb_set(claims, '{app_role}', to_jsonb(v_role), true);
    claims := jsonb_set(claims, '{user_role}', to_jsonb(v_role), true);
  else
    claims := jsonb_set(claims, '{app_role}', 'null'::jsonb, true);
    claims := jsonb_set(claims, '{user_role}', 'null'::jsonb, true);
  end if;

  event := jsonb_set(event, '{claims}', claims, true);
  return event;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_auth_user_created();

create trigger guard_parking_spots_before_write
  before insert or update on public.parking_spots
  for each row execute function public.guard_parking_spot_changes();
