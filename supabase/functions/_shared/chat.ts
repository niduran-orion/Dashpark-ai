import { serviceGet } from "./supabase.ts";

const localSharedSpaceWebhookUrl = Deno.env.get("CHAT_SHARED_SPACE_WEBHOOK_URL") ?? "";

type SystemSettingRow = {
  key: string;
  value: unknown;
};

function normalizeWebhookUrl(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }

  if (value && typeof value === "object" && "url" in value) {
    const url = (value as { url?: unknown }).url;
    return typeof url === "string" ? url.trim() : "";
  }

  return "";
}

export async function getSharedSpaceWebhookUrl(): Promise<string> {
  if (localSharedSpaceWebhookUrl) {
    return localSharedSpaceWebhookUrl;
  }

  const response = await serviceGet(
    "/rest/v1/system_settings?select=key,value&key=eq.chat_shared_space_webhook_url",
  );

  if (!response.ok) {
    return "";
  }

  const rows = (await response.json()) as SystemSettingRow[];
  const row = rows.find((item) => item.key === "chat_shared_space_webhook_url");
  return normalizeWebhookUrl(row?.value);
}

export async function notifySharedSpace(message: string): Promise<boolean> {
  const webhookUrl = await getSharedSpaceWebhookUrl();
  if (!webhookUrl) {
    return false;
  }

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text: message }),
  });

  return response.ok;
}
