import { badRequest, corsHeaders, jsonResponse, methodNotAllowed, readJson } from "../_shared/http.ts";
import { notifySharedSpace } from "../_shared/chat.ts";
import { callRpc } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return methodNotAllowed();

  const body = await readJson<{ user_id?: string; reservation_date?: string; spot_id?: string; action?: string }>(req);
  if (!body.user_id || !body.reservation_date || !body.spot_id || !body.action) {
    return badRequest("invalid_payload");
  }

  const rpc = await callRpc(
    "release_from_chat",
    {
      p_user_id: body.user_id,
      p_reservation_date: body.reservation_date,
      p_spot_id: body.spot_id,
      p_action: body.action,
    },
    req.headers.get("Authorization"),
    true,
  );

  if (!rpc.ok) return jsonResponse(rpc.data ?? { error: "rpc_failed" }, { status: rpc.status });

  const reservations = Array.isArray(rpc.data) ? rpc.data : [];
  const actionLabel = body.action.replaceAll("_", " ");
  const notifySharedSpaceResult = reservations.length > 0
    ? await notifySharedSpace(
      `Dashpark-ai: se ejecutó '${actionLabel}' para el usuario ${body.user_id} en el puesto ${body.spot_id} (${body.reservation_date}).`,
    )
    : false;

  return jsonResponse({ data: rpc.data, notify_shared_space: notifySharedSpaceResult });
});
