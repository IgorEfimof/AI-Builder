/**
 * AI Builder Pro — Cloudflare Workers AI proxy
 *
 * Required Worker secrets:
 *   CF_ACCOUNT_ID
 *   CF_API_TOKEN
 *   APP_ACCESS_TOKEN
 *
 * Keep all three values in Cloudflare Worker secrets. Never commit them.
 */
const MODEL_ALLOWLIST = new Set(["@cf/zai-org/glm-4.7-flash"]);
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-App-Token",
  "Access-Control-Max-Age": "86400"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS }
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
    if (suppliedToken.length !== env.APP_ACCESS_TOKEN.length ||
        suppliedToken !== env.APP_ACCESS_TOKEN) {
      return json({ error: { message: "Unauthorized: invalid app access token." } }, 401);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: { message: "Request body must be valid JSON." } }, 400);
    }

    const model = body?.model || "@cf/zai-org/glm-4.7-flash";
    if (!MODEL_ALLOWLIST.has(model)) {
      return json({ error: { message: "This model is not enabled on this Worker." } }, 400);
    }
    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      return json({ error: { message: "messages must be a non-empty array." } }, 400);
    }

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
        body: JSON.stringify({
          model,
          messages: body.messages,
          temperature: typeof body.temperature === "number" ? body.temperature : 0.3,
          max_tokens: Math.min(Number(body.max_tokens) || 2048, 8192),
          stream: false
        }),
        signal: controller.signal
      });

      const responseText = await upstream.text();
      return new Response(responseText, {
        status: upstream.status,
        headers: {
          "Content-Type": upstream.headers.get("Content-Type") || "application/json",
          ...CORS_HEADERS
        }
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
