import { badRequest, corsHeaders, jsonResponse, methodNotAllowed } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "GET" && req.method !== "POST") return methodNotAllowed();

  const authHeader = req.headers.get("Authorization");
  let dates: string[] | undefined;

  if (req.method === "GET") {
    const raw = new URL(req.url).searchParams.get("dates");
    dates = raw ? raw.split(",").map((value) => value.trim()).filter(Boolean) : undefined;
  } else {
    const body = await req.json().catch(() => ({}));
    dates = Array.isArray(body?.dates) ? body.dates : undefined;
  }

  const rpc = await callRpc("get_availability", { p_dates: dates }, authHeader, false);
  if (!rpc.ok) return jsonResponse(rpc.data ?? { error: "rpc_failed" }, { status: rpc.status });

  return jsonResponse({ data: rpc.data });
});
