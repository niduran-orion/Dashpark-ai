import { badRequest, corsHeaders, jsonResponse, methodNotAllowed, readJson } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return methodNotAllowed();

  const authHeader = req.headers.get("Authorization");
  const body = await readJson<{ spot_id?: string; reserved_for_user_id?: string | null }>(req);
  if (!body.spot_id) return badRequest("invalid_payload");

  const rpc = await callRpc(
    "admin_assign_or_release",
    {
      p_spot_id: body.spot_id,
      p_reserved_for_user_id: body.reserved_for_user_id ?? null,
    },
    authHeader,
    false,
  );

  if (!rpc.ok) return jsonResponse(rpc.data ?? { error: "rpc_failed" }, { status: rpc.status });
  return jsonResponse({ data: rpc.data });
});
