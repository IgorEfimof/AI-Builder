# Cloudflare Workers AI proxy

This Worker connects AI Builder Pro to Cloudflare Workers AI without exposing the Cloudflare API token in the browser.

## Cloudflare setup

1. In Cloudflare Dashboard, create a Worker named `ai-builder-cloudflare`, or use the existing Worker.
2. Deploy from this directory with Wrangler:
   ```bash
   cd cloudflare-worker
   npx wrangler deploy
   ```
   The `wrangler.jsonc` file configures the Worker entry point and a native rate-limiting binding named `AI_RATE_LIMITER` (10 requests per 60 seconds per IP).
3. Open **Settings → Variables and Secrets** and add these three values as secrets:
   - `CF_ACCOUNT_ID` — the Account ID shown on the Workers AI REST API page.
   - `CF_API_TOKEN` — the Workers AI API token created for this account.
   - `APP_ACCESS_TOKEN` — a separate long random password you create. Do not reuse the Cloudflare API token.
4. If deploying through the Dashboard instead of Wrangler, add a **Rate Limiting** binding:
   - Variable name: `AI_RATE_LIMITER`
   - Limit: `10` requests
   - Period: `60` seconds
   - Namespace identifier: `1001` (or another unique numeric identifier).
5. Save and deploy the Worker.

The expected Worker URL for this account is:
`https://ai-builder-cloudflare.rromanov2023.workers.dev`

## Режим использования

Этот Worker — дополнительный облачный режим AI Builder Pro, а не BYOK-подключение клиента. Запросы выполняются с использованием Cloudflare-аккаунта, на котором развернут Worker, и расходуют доступные ему лимиты/ресурсы. Токен `APP_ACCESS_TOKEN` — только общий пропуск к этому Worker; он не является индивидуальной лицензией или системой учёта клиентов.

Если продукт распространяется как приложение с собственными ключами пользователей, не требуйте этот Worker для работы с OpenRouter или другими независимыми BYOK-подключениями.

## AI Builder Pro setup

1. Open AI Builder Pro after the updated Worker is deployed.
2. Open **API Keys → Cloudflare AI**.
3. Enter the same `APP_ACCESS_TOKEN` value you saved as a Worker secret.
4. Save, then press **Check Cloudflare AI**.

## Request protections

The Worker:
- Rejects request bodies larger than 256 KB.
- Accepts at most 40 messages per request.
- Caps generated output at 4,096 tokens.
- Clamps temperature to the supported range.
- Applies a 10-requests-per-minute per-IP limit when the `AI_RATE_LIMITER` binding is configured.
- Keeps the Cloudflare API token and Account ID on the server.

**Important:** The shared `APP_ACCESS_TOKEN` is an interim access gate, not individual customer authentication: a user who can use the browser app can inspect and reuse that token. Do not treat this setup as ready for unrestricted public or paid customer access. Individual accounts, server-verified customer entitlements, and per-customer quotas are a separate next stage.

The Worker only permits `@cf/google/gemma-4-26b-a4b-it`; it rejects other model IDs. Workers AI usage is subject to Cloudflare's current allowance, pricing, and model availability. Check Cloudflare's current pricing before enabling paid usage.

## Important

- Never commit secret values to GitHub.
- Never use the Cloudflare API token as the app access token.
- This Worker does not alter the existing OpenRouter, Ollama, or Z.ai endpoints.
