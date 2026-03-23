import { badRequest, corsHeaders, jsonResponse, methodNotAllowed, readJson } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return methodNotAllowed();

  const body = await readJson<{ block?: string; cutoff_ts?: string }>(req);
  if (!body.block || !body.cutoff_ts) return badRequest("invalid_payload");

  const rpc = await callRpc(
    "expire_unchecked_blocks",
    {
      p_block: body.block,
      p_cutoff_ts: body.cutoff_ts,
    },
    req.headers.get("Authorization"),
    true,
  );

  if (!rpc.ok) return jsonResponse(rpc.data ?? { error: "rpc_failed" }, { status: rpc.status });
  return jsonResponse({ data: rpc.data });
});
