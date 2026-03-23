export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
};

export function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders,
      ...(init.headers ?? {}),
    },
    ...init,
  });
}

export async function readJson<T>(req: Request): Promise<T> {
  const text = await req.text();
  return (text ? JSON.parse(text) : {}) as T;
}

export function methodNotAllowed() {
  return jsonResponse({ error: "method_not_allowed" }, { status: 405 });
}

export function badRequest(message: string, details?: unknown) {
  return jsonResponse({ error: message, details }, { status: 400 });
}
