import { badRequest, corsHeaders, jsonResponse, methodNotAllowed, readJson } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return methodNotAllowed();

  const authHeader = req.headers.get("Authorization");
  const body = await readJson<{ reservation_date?: string; spot_id?: string; blocks?: string[] }>(req);
  if (!body.reservation_date || !body.spot_id || !Array.isArray(body.blocks)) {
    return badRequest("invalid_payload");
  }

  const rpc = await callRpc(
    "create_reservation",
    {
      p_reservation_date: body.reservation_date,
      p_spot_id: body.spot_id,
      p_blocks: body.blocks,
    },
    authHeader,
    false,
  );

  if (!rpc.ok) return jsonResponse(rpc.data ?? { error: "rpc_failed" }, { status: rpc.status });
  return jsonResponse({ data: rpc.data });
});
