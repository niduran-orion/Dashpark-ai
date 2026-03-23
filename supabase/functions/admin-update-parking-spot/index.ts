import { badRequest, corsHeaders, jsonResponse, methodNotAllowed, readJson } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return methodNotAllowed();

  const authHeader = req.headers.get("Authorization");
  const body = await readJson<Record<string, unknown>>(req);
  if (typeof body.spot_number !== "string" || typeof body.spot_type !== "string") {
    return badRequest("invalid_payload");
  }

  const rpc = await callRpc(
    "admin_update_parking_spot",
    {
      p_spot_id: typeof body.spot_id === "string" ? body.spot_id : null,
      p_spot_number: body.spot_number,
      p_floor: typeof body.floor === "string" ? body.floor : null,
      p_notes: typeof body.notes === "string" ? body.notes : null,
      p_spot_type: body.spot_type,
      p_is_active: typeof body.is_active === "boolean" ? body.is_active : true,
      p_reserved_for_user_id: typeof body.reserved_for_user_id === "string" ? body.reserved_for_user_id : null,
    },
    authHeader,
    false,
  );

  if (!rpc.ok) return jsonResponse(rpc.data ?? { error: "rpc_failed" }, { status: rpc.status });
  return jsonResponse({ data: rpc.data });
});
