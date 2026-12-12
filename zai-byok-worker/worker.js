/**
 * AI Builder Pro — Z.ai BYOK relay.
 * The customer's Z.ai API key is forwarded only for the current request.
 * It is never stored, logged, or written to Worker environment variables.
 */
const UPSTREAM = "https://api.z.ai/api/paas/v4/chat/completions";
const MAX_BODY_BYTES = 256 * 1024;
const MAX_MESSAGES = 40;
const MAX_OUTPUT_TOKENS = 8192;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-ZAI-API-Key",
  "Access-Control-Max-Age": "86400"
};

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...extra }
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return json({ error: { message: "Use POST /v1/chat/completions" } }, 405);

    const apiKey = request.headers.get("X-ZAI-API-Key") || "";
    if (!apiKey || apiKey.length > 512 || /[\r\n]/.test(apiKey)) {
      return json({ error: { message: "A valid Z.ai API key is required." } }, 401);
    }

    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > MAX_BODY_BYTES) return json({ error: { message: "Request is too large (256 KB maximum)." } }, 413);

    let body;
    try { body = await request.json(); }
    catch { return json({ error: { message: "Request body must be valid JSON." } }, 400); }

    if (JSON.stringify(body).length > MAX_BODY_BYTES) return json({ error: { message: "Request is too large (256 KB maximum)." } }, 413);
    if (!Array.isArray(body?.messages) || body.messages.length < 1 || body.messages.length > MAX_MESSAGES) {
      return json({ error: { message: "messages must contain between 1 and 40 items." } }, 400);
    }
    if (typeof body.model !== "string" || !/^glm-[a-zA-Z0-9.-]+$/.test(body.model)) {
      return json({ error: { message: "Invalid Z.ai model identifier." } }, 400);
    }

    if (env.ZAI_RATE_LIMITER) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success } = await env.ZAI_RATE_LIMITER.limit({ key: `ip:${ip}` });
      if (!success) return json({ error: { message: "Too many requests. Please wait and try again.", type: "rate_limit_exceeded" } }, 429, { "Retry-After": "60" });
    }

    const requested = Number(body.max_tokens);
    const maxTokens = Number.isFinite(requested) && requested > 0
      ? Math.min(Math.floor(requested), MAX_OUTPUT_TOKENS)
      : 2048;
    const payload = {
      model: body.model,
      messages: body.messages,
      temperature: typeof body.temperature === "number" ? Math.max(0, Math.min(body.temperature, 2)) : 0.3,
      max_tokens: maxTokens,
      ...(body.thinking?.type === "disabled"
        ? { thinking: { type: "disabled" } }
        : {}),
      stream: false
    };

    try {
      const upstream = await fetch(UPSTREAM, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      const responseBody = await upstream.text();
      return new Response(responseBody, {
        status: upstream.status,
        headers: { "Content-Type": upstream.headers.get("Content-Type") || "application/json", ...CORS, "Cache-Control": "no-store" }
      });
    } catch (error) {
      console.error("Z.ai upstream request failed", { name: error?.name || "Error" });
      return json({ error: { message: "Could not reach Z.ai. Please try again." } }, 502);
    }
  }
};
