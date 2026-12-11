const MODEL = "@cf/openai/gpt-oss-20b";
const MAX_BODY_BYTES = 256 * 1024;
const MAX_MESSAGES = 40;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-App-Token",
  "Access-Control-Max-Age": "86400"
};

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extra
    }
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

    if (!env.APP_ACCESS_TOKEN || !env.AI) {
      return json({ error: { message: "Preview Worker is missing its AI binding or access token." } }, 500);
    }

    const supplied = request.headers.get("X-App-Token") || "";
    if (supplied.length !== env.APP_ACCESS_TOKEN.length || supplied !== env.APP_ACCESS_TOKEN) {
      return json({ error: { message: "Unauthorized: invalid app access token." } }, 401);
    }

    if (env.AI_RATE_LIMITER) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success } = await env.AI_RATE_LIMITER.limit({ key: `ip:${ip}` });
      if (!success) {
        return json(
          { error: { message: "Too many requests. Please wait one minute and try again.", type: "rate_limit_exceeded" } },
          429,
          { "Retry-After": "60" }
        );
      }
    }

    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > MAX_BODY_BYTES) {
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

    if (body?.model && body.model !== MODEL) {
      return json({ error: { message: "This model is not enabled on this Worker." } }, 400);
    }

    if (!Array.isArray(body?.messages) || body.messages.length < 1 || body.messages.length > MAX_MESSAGES) {
      return json({ error: { message: "messages must contain between 1 and 40 items." } }, 400);
    }

    const requested = Number(body.max_tokens);
    const maxTokens = Number.isFinite(requested) && requested > 0
      ? Math.max(1024, Math.min(Math.floor(requested), 4096))
      : 2048;

    const temperature = typeof body.temperature === "number"
      ? Math.max(0, Math.min(body.temperature, 2))
      : 0.3;

    const started = Date.now();

    try {
      const result = await env.AI.run(
        MODEL,
        {
          messages: body.messages,
          temperature,
          max_tokens: maxTokens,
          stream: false
        },
        { rejectIfBusy: true }
      );

      const responsesText = Array.isArray(result?.output)
        ? result.output
            .filter(item => item?.type === "message")
            .flatMap(item => Array.isArray(item.content) ? item.content : [])
            .filter(part => part?.type === "output_text" || typeof part?.text === "string")
            .map(part => part.text || "")
            .join("\n")
        : "";

      const message = result?.choices?.[0]?.message;
      const finishReason = result?.choices?.[0]?.finish_reason;

      if (finishReason === "length") {
        return json({
          error: {
            message: "AI response was truncated. Please retry with a larger token limit.",
            type: "incomplete_ai_response"
          }
        }, 502);
      }

      const content =
        (typeof message?.content === "string" && message.content.trim() ? message.content : null) ??
        (typeof result?.response === "string" && result.response.trim() ? result.response : null) ??
        (typeof result?.output_text === "string" && result.output_text.trim() ? result.output_text : null) ??
        (responsesText.trim() ? responsesText : null);

      if (typeof content !== "string" || !content.trim()) {
        console.error("Workers AI returned no final text", {
          finishReason: finishReason || null,
          hasReasoning: typeof message?.reasoning === "string" ||
            typeof message?.reasoning_content === "string"
        });
        return json({
          error: {
            message: "AI did not return a final text response. Please retry.",
            type: "invalid_ai_response"
          }
        }, 502);
      }
      const completion = Array.isArray(result?.choices) && result.choices.length
        ? {
            ...result,
            choices: result.choices.map((choice, index) =>
              index === 0
                ? {
                    ...choice,
                    message: {
                      ...(choice?.message || {}),
                      role: "assistant",
                      content
                    }
                  }
                : choice
            )
          }
        : {
            object: "chat.completion",
            choices: [{
              index: 0,
              message: { role: "assistant", content },
              finish_reason: "stop"
            }]
          };

      return json(completion, 200, {
        "X-AI-Elapsed-Ms": String(Date.now() - started)
      });
    } catch (error) {
      const message = String(error?.message || error);
      const busy = /capacity|busy|3040/i.test(message);

      console.error("Workers AI binding request failed", {
        type: busy ? "capacity_busy" : "ai_error",
        name: error?.name || "Error",
        message: message.slice(0, 300),
        elapsed_ms: Date.now() - started
      });

      return json({
        error: {
          message: busy
            ? "Cloudflare AI is temporarily busy. Please retry in a few seconds."
            : "Cloudflare AI request failed. Please try again.",
          type: busy ? "capacity_busy" : "upstream_error"
        }
      }, busy ? 429 : 502);
    }
  }
};
