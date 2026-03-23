import { badRequest, corsHeaders, jsonResponse, methodNotAllowed, readJson } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return methodNotAllowed();

  const authHeader = req.headers.get("Authorization");
  const body = await readJson<{ reservation_ids?: string[] }>(req);
  if (!Array.isArray(body.reservation_ids) || body.reservation_ids.length === 0) {
    return badRequest("invalid_payload");
  }

  const rpc = await callRpc("cancel_reservation", { p_reservation_ids: body.reservation_ids }, authHeader, false);
  if (!rpc.ok) return jsonResponse(rpc.data ?? { error: "rpc_failed" }, { status: rpc.status });

  return jsonResponse({ data: rpc.data });
});
