# Cloudflare Workers AI proxy

This Worker connects AI Builder Pro to Cloudflare Workers AI without exposing the Cloudflare API token in the browser.

## Cloudflare setup

1. In Cloudflare Dashboard, create a Worker named `ai-builder-cloudflare`.
2. Open **Edit code** and replace the starter code with the contents of `cloudflare-worker/worker.js`.
3. Deploy the Worker.
4. Open **Settings → Variables and Secrets** and add these three values as secrets:
   - `CF_ACCOUNT_ID` — the Account ID shown on the Workers AI REST API page.
   - `CF_API_TOKEN` — the Workers AI API token created for this account.
   - `APP_ACCESS_TOKEN` — a separate long random password you create. Do not reuse the Cloudflare API token.
5. Under the Worker **Settings → Bindings**, add a **Rate Limiting** binding:
   - Variable name: `AI_RATE_LIMITER`
   - Limit: `10` requests
   - Period: `60` seconds
   - Use a unique namespace identifier if Cloudflare asks for one.
6. Save and deploy the Worker.

The expected Worker URL for this account is:
`https://ai-builder-cloudflare.rromanov2023.workers.dev`

## AI Builder Pro setup

1. Open AI Builder Pro after the updated branch is deployed.
2. Open **API Keys → Cloudflare AI**.
3. Enter the same `APP_ACCESS_TOKEN` value you saved as a Worker secret.
4. Save, then press **Check Cloudflare AI**.

## Request protections

The Worker now:
- Rejects request bodies larger than 256 KB.
- Accepts at most 40 messages per request.
- Caps generated output at 4,096 tokens.
- Clamps temperature to the supported range.
- Applies a 10-requests-per-minute per-IP limit when the `AI_RATE_LIMITER` binding is configured.
- Keeps the Cloudflare API token and Account ID on the server.

**Important:** Until the `AI_RATE_LIMITER` binding is configured in Cloudflare, the per-IP request limit is not active. The size and token caps still apply. The shared `APP_ACCESS_TOKEN` is an interim access gate, not individual customer authentication: a user who can use the browser app can inspect and reuse that token. Do not treat this setup as ready for unrestricted public or paid customer access. Individual accounts, server-verified customer entitlements, and per-customer quotas are a separate next stage.

The Worker only permits `@cf/zai-org/glm-4.7-flash`; it rejects other model IDs. Workers AI usage is subject to Cloudflare's current allowance, pricing, and model availability. Check Cloudflare's current pricing before enabling paid usage.

## Important

- Never commit secret values to GitHub.
- Never use the Cloudflare API token as the app access token.
- This Worker does not alter the existing OpenRouter, Ollama, or Z.ai endpoints.
