import { badRequest, corsHeaders, jsonResponse, methodNotAllowed, readJson } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return methodNotAllowed();

  const authHeader = req.headers.get("Authorization");
  const body = await readJson<{ reservation_id?: string }>(req);
  if (!body.reservation_id) {
    return badRequest("invalid_payload");
  }

  const rpc = await callRpc("checkin_reservation", { p_reservation_id: body.reservation_id }, authHeader, false);
  if (!rpc.ok) return jsonResponse(rpc.data ?? { error: "rpc_failed" }, { status: rpc.status });

  return jsonResponse({ data: rpc.data });
});
