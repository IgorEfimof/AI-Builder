/**
 * AI Builder Pro — Cloudflare Workers AI proxy
 *
 * Required Worker secrets: CF_ACCOUNT_ID, CF_API_TOKEN, APP_ACCESS_TOKEN.
 * Recommended Cloudflare binding: AI_RATE_LIMITER (10 requests per 60 seconds).
 */
const MODEL_ALLOWLIST = new Set(["@cf/google/gemma-4-26b-a4b-it"]);
const MAX_BODY_BYTES = 256 * 1024;
const MAX_MESSAGES = 40;
const MAX_OUTPUT_TOKENS = 4096;
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-App-Token",
  "Access-Control-Max-Age": "86400"
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS, ...extraHeaders }
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== "POST") {
      return json({ error: { message: "Use POST /v1/chat/completions" } }, 405);
    }
    if (!env.CF_ACCOUNT_ID || !env.CF_API_TOKEN || !env.APP_ACCESS_TOKEN) {
      return json({ error: { message: "Worker is missing required secrets." } }, 500);
    }

    const suppliedToken = request.headers.get("X-App-Token") || "";
    if (suppliedToken.length !== env.APP_ACCESS_TOKEN.length || suppliedToken !== env.APP_ACCESS_TOKEN) {
      return json({ error: { message: "Unauthorized: invalid app access token." } }, 401);
    }

    // Configure this native Cloudflare binding before public/commercial use.
    if (env.AI_RATE_LIMITER) {
      const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success } = await env.AI_RATE_LIMITER.limit({ key: `ip:${clientIp}` });
      if (!success) {
        return json(
          { error: { message: "Too many requests. Please wait one minute and try again.", type: "rate_limit_exceeded" } },
          429,
          { "Retry-After": "60" }
        );
      }
    }

    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return json({ error: { message: "Request is too large. Maximum size is 256 KB." } }, 413);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: { message: "Request body must be valid JSON." } }, 400);
    }
    if (JSON.stringify(body).length > MAX_BODY_BYTES) {
      return json({ error: { message: "Request is too large. Maximum size is 256 KB." } }, 413);
    }

    const model = body?.model || "@cf/google/gemma-4-26b-a4b-it";
    if (!MODEL_ALLOWLIST.has(model)) {
      return json({ error: { message: "This model is not enabled on this Worker." } }, 400);
    }
    if (!Array.isArray(body?.messages) || body.messages.length < 1 || body.messages.length > MAX_MESSAGES) {
      return json({ error: { message: "messages must contain between 1 and 40 items." } }, 400);
    }

    const requestedTokens = Number(body.max_tokens);
    const maxTokens = Number.isFinite(requestedTokens) && requestedTokens > 0
      ? Math.min(Math.floor(requestedTokens), MAX_OUTPUT_TOKENS)
      : 2048;
    const temperature = typeof body.temperature === "number"
      ? Math.max(0, Math.min(body.temperature, 2))
      : 0.3;

    const upstreamUrl = `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/ai/v1/chat/completions`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort("upstream_timeout"), 90000);
    try {
      const upstream = await fetch(upstreamUrl, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.CF_API_TOKEN}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ model, messages: body.messages, temperature, max_tokens: maxTokens, stream: false }),
        signal: controller.signal
      });
      const responseText = await upstream.text();
      return new Response(responseText, {
        status: upstream.status,
        headers: { "Content-Type": upstream.headers.get("Content-Type") || "application/json", ...CORS_HEADERS }
      });
    } catch (error) {
      const timedOut = controller.signal.aborted;
      console.error("Workers AI upstream request failed", {
        type: timedOut ? "timeout" : "fetch_error",
        name: error?.name || "Error"
      });
      return json({
        error: {
          message: timedOut
            ? "Cloudflare AI did not respond within 90 seconds. Please try again."
            : "Could not reach Cloudflare AI. Please try again shortly.",
          type: timedOut ? "upstream_timeout" : "upstream_unavailable"
        }
      }, timedOut ? 504 : 502);
    } finally {
      clearTimeout(timeoutId);
    }
  }
};
