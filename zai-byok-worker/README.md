# Z.ai BYOK relay

This Worker relays AI Builder Pro requests to Z.ai using each customer's own API key.

## Deploy

From this directory:

```bash
npx wrangler deploy
```

No API key, account ID, or other secret is required in Worker settings. The customer supplies their own Z.ai API key in AI Builder Pro.

The expected URL is:

`https://ai-builder-zai-byok.<your-workers-subdomain>.workers.dev`

The app currently points to the account-specific URL configured in `index.html`. If your Workers subdomain differs, update `ZAI_WORKER_URL` there before deployment.

## Security and billing

- The browser sends the customer's key to this Worker over HTTPS in `X-ZAI-API-Key`.
- The Worker forwards it to the fixed Z.ai API endpoint as a Bearer token.
- The Worker does not persist or log the key and does not place it in environment variables.
- Z.ai bills the customer's own account; this relay does not use the app owner's Z.ai balance.
- The Worker validates request size, message count, model identifier, and output token limit.
- A native rate-limit binding is declared as 30 requests per minute per IP. Configure/deploy the binding through Wrangler; it is optional at runtime if not present.

This relay is a transport proxy, not an encrypted vault: the key is present in request memory while the request is processed. Anyone who controls the customer's browser session or injects malicious JavaScript into the app could potentially access it. Use only a trusted device and trusted app deployment.

## Supported endpoint

The relay uses Z.ai's OpenAI-compatible general API endpoint:
`https://api.z.ai/api/paas/v4/chat/completions`

For Coding Plan subscriptions, a different endpoint may be required. This first version targets the general API key and endpoint.
