import { badRequest } from "./http.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function assertEnv() {
  if (!supabaseUrl) throw new Error("SUPABASE_URL is not configured");
}

async function rpcFetch(name: string, body: unknown, key: string, authHeader?: string) {
  assertEnv();
  const headers: Record<string, string> = {
    apikey: key,
    Authorization: authHeader ?? `Bearer ${key}`,
    "Content-Type": "application/json",
  };

  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body ?? {}),
  });

  const text = await response.text();
  const data = text ? safeJson(text) : null;

  if (!response.ok) {
    return { ok: false as const, status: response.status, data };
  }

  return { ok: true as const, status: response.status, data };
}

export async function callUserRpc(name: string, body: unknown, authHeader: string | null) {
  if (!anonKey) {
    return { ok: false as const, status: 500, data: { error: "SUPABASE_ANON_KEY is not configured" } };
  }

  return rpcFetch(name, body, anonKey, authHeader ?? undefined);
}

export async function callServiceRpc(name: string, body: unknown) {
  if (!serviceRoleKey) {
    return { ok: false as const, status: 500, data: { error: "SUPABASE_SERVICE_ROLE_KEY is not configured" } };
  }

  return rpcFetch(name, body, serviceRoleKey);
}

export async function callRpc(name: string, body: unknown, authHeader: string | null, preferService = false) {
  if (preferService || !authHeader) {
    return await callServiceRpc(name, body);
  }

  return await callUserRpc(name, body, authHeader);
}

export async function serviceGet(path: string) {
  assertEnv();

  if (!serviceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  }

  return await fetch(`${supabaseUrl}${path}`, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  });
}

export function ensureOk<T>(result: { ok: boolean; status: number; data: T | null }) {
  if (!result.ok) {
    return badRequest("rpc_failed", result.data);
  }

  return result.data as T;
}

function safeJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
