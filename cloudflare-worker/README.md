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
5. Save and redeploy if Cloudflare requests it.

The expected Worker URL for this account is:
`https://ai-builder-cloudflare.rromanov2023.workers.dev`

## AI Builder Pro setup

1. Open AI Builder Pro after the updated branch is deployed.
2. Open **API Keys → Cloudflare AI**.
3. Enter the same `APP_ACCESS_TOKEN` value you saved as a Worker secret.
4. Save, then press **Check Cloudflare AI**.

The Cloudflare API token and Account ID are never entered into the app. The Worker only permits the free-tier model `@cf/zai-org/glm-4.7-flash`; it rejects other model IDs so the app cannot accidentally select a different paid model through this proxy.

## Important

- Do not commit any secret values to GitHub.
- Do not use the Cloudflare API token as the app access token.
- Workers AI usage is subject to Cloudflare's current free allocation and model availability. Requests can stop when the free daily allocation is exhausted.
- This Worker does not alter the existing OpenRouter, Ollama, or Z.ai endpoints.
