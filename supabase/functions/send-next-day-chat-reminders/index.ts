import { corsHeaders, jsonResponse, methodNotAllowed } from "../_shared/http.ts";
import { bookingWindowDates, companyNowIso, nextBusinessDay } from "../_shared/business.ts";
import { serviceGet } from "../_shared/supabase.ts";

function buildActions(blocks: Set<string>) {
  const hasAm = blocks.has("AM");
  const hasPm = blocks.has("PM");
  const actions = [{ key: "keep_all", label: "Keep all" }];

  if (hasAm && hasPm) {
    actions.push({ key: "release_am", label: "Release AM" });
    actions.push({ key: "release_pm", label: "Release PM" });
    actions.push({ key: "release_all", label: "Release all" });
    return actions;
  }

  if (hasAm) actions.push({ key: "release_am", label: "Release AM" });
  if (hasPm) actions.push({ key: "release_pm", label: "Release PM" });
  if (hasAm || hasPm) actions.push({ key: "release_all", label: "Release all" });

  return actions;
}

async function loadSettings() {
  const response = await serviceGet('/rest/v1/system_settings?select=key,value&key=in.(chat_shared_space_id,chat_reminder_time,company_email_domain)');
  if (!response.ok) return [] as Array<{ key: string; value: unknown }>;
  return await response.json();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return methodNotAllowed();

  const reminderDate = nextBusinessDay(new Date());
  const settings = await loadSettings();

  const response = await serviceGet(
    `/rest/v1/reservations?select=id,user_id,reservation_date,time_block,status,chat_reminder_sent_at,spot:parking_spots(id,spot_number,floor,notes),profile:profiles(id,email,full_name,chat_resource_name)&reservation_date=eq.${reminderDate}&status=in.(reserved,checked_in)`
  );

  if (!response.ok) {
    return jsonResponse({ error: "failed_to_load_reservations" }, { status: response.status });
  }

  const reservations = await response.json();
  const grouped = new Map<string, any[]>();

  for (const row of reservations as Array<any>) {
    const key = row.user_id;
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }

  const users = Array.from(grouped.entries()).map(([user_id, rows]) => {
    const blocks = new Set<string>();
    for (const row of rows) blocks.add(String(row.time_block));

    return {
      user_id,
      chat_resource_name: rows[0]?.profile?.chat_resource_name ?? null,
      email: rows[0]?.profile?.email ?? null,
      full_name: rows[0]?.profile?.full_name ?? null,
      blocks: Array.from(blocks),
      actions: buildActions(blocks),
      reservations: rows,
      card: {
        header: {
          title: "Tomorrow's parking reminder",
          subtitle: rows[0]?.profile?.full_name ?? rows[0]?.profile?.email ?? "Employee",
        },
        sections: [
          {
            widgets: [
              {
                decoratedText: {
                  text: `You have ${rows.length} reservation block(s) for ${reminderDate}.`,
                },
              },
            ],
          },
          {
            widgets: [
              {
                buttons: buildActions(blocks).map((action) => ({
                  text: action.label,
                  onClick: {
                    action: {
                      function: "handle-chat-action",
                      parameters: [
                        { key: "action", value: action.key },
                        { key: "user_id", value: user_id },
                        { key: "date", value: reminderDate },
                      ],
                    },
                  },
                })),
              },
            ],
          },
        ],
      },
    };
  });

  return jsonResponse({
    reminder_date: reminderDate,
    current_business_date: companyNowIso(),
    booking_window: bookingWindowDates(),
    settings,
    users,
    chat_shared_space_id: settings.find((item) => item.key === "chat_shared_space_id")?.value ?? null,
    chat_transport: "stub",
  });
});
