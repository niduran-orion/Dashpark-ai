import { corsHeaders, jsonResponse, methodNotAllowed, readJson } from "../_shared/http.ts";
import { notifySharedSpace } from "../_shared/chat.ts";
import { callRpc } from "../_shared/supabase.ts";

function extractAction(body: Record<string, unknown>) {
  const parameterAction = Array.isArray((body as any)?.action?.parameters)
    ? (body as any).action.parameters.find((item: any) => item?.key === "action")?.value
    : null;

  return (parameterAction ?? (body as any)?.action ?? (body as any)?.parameters?.action ?? "").toString();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return methodNotAllowed();

  const body = await readJson<Record<string, unknown>>(req);
  const action = extractAction(body);
  const userId = String((body as any)?.user_id ?? (body as any)?.userId ?? "");
  const reservationDate = String((body as any)?.reservation_date ?? (body as any)?.date ?? "");
  const spotId = String((body as any)?.spot_id ?? (body as any)?.spotId ?? "");

  if (!action || !userId || !reservationDate || !spotId) {
    return jsonResponse({ text: "No action taken." });
  }

  const rpc = await callRpc(
    "release_from_chat",
    {
      p_user_id: userId,
      p_reservation_date: reservationDate,
      p_spot_id: spotId,
      p_action: action,
    },
    req.headers.get("Authorization"),
    true,
  );

  if (!rpc.ok) return jsonResponse(rpc.data ?? { error: "rpc_failed" }, { status: rpc.status });

  const reservations = Array.isArray(rpc.data) ? rpc.data : [];
  const notifySharedSpaceResult =
    reservations.length > 0 && action !== "keep_all"
      ? await notifySharedSpace(
        `Dashpark-ai: se ejecutó '${action.replaceAll("_", " ")}' para el usuario ${userId} en el puesto ${spotId} (${reservationDate}).`,
      )
      : false;

  return jsonResponse({
    text: "Reservation updated.",
    action,
    notify_shared_space: notifySharedSpaceResult,
    data: rpc.data,
  });
});
