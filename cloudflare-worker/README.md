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

The Cloudflare API token and Account ID are never entered into the app. The Worker only permits `@cf/zai-org/glm-4.7-flash`; it rejects other model IDs. Cloudflare's Workers AI Free plan includes a shared allowance of 10,000 Neurons per day. GLM-4.7 Flash is available on the Free plan within that allowance; once the daily allowance is exhausted, requests stop until the reset. On the Paid plan, usage above the included allowance is billed at Cloudflare's published rate (currently $0.011 per 1,000 Neurons). The model's published token-equivalent rates are $0.060 per million input tokens and $0.400 per million output tokens. Check the current pricing before relying on these figures.

## Important

- Do not commit any secret values to GitHub.
- Do not use the Cloudflare API token as the app access token.
- Workers AI usage is subject to Cloudflare's current free allocation and model availability. Requests can stop when the free daily allocation is exhausted.
- This Worker does not alter the existing OpenRouter, Ollama, or Z.ai endpoints.
