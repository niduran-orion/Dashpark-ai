insert into public.system_settings (key, value, description)
values (
  'chat_shared_space_webhook_url',
  'null'::jsonb,
  'Google Chat incoming webhook URL used only for the shared broadcast space.'
)
on conflict (key)
do update
set description = excluded.description,
    updated_at = now();
