# Cloudflare Workers AI for Budget

Settings → Integrations → Cloudflare Workers AI. Enter the Cloudflare account ID and an account-scoped API token with Workers AI permissions. Do not send tokens in chat or commit them. Prefer a Free account; the application request cap is not a billing guarantee.

The API verifies Firebase ID tokens. Credentials live in the server-only users/{uid}/privateIntegrations/cloudflareAi document. Encryption uses BUDGET_CLOUDFLARE_KEY_ENCRYPTION_KEY (32 bytes as hex), or the existing BUDGET_GROK_KEY_ENCRYPTION_KEY with a distinct HMAC-derived key. BUDGET_FIREBASE_SERVICE_ACCOUNT is required. Do not rotate encryption credentials without a migration or reconnection.

Connection requires a successful live inference response. The user can test or disconnect. Daily cap 30 requests per Budget user, UTC, including attempts. No autonomous actions, raw transactions or past chat history are passed by this provider. In privacy mode only the current user request is sent. Cloudflare is preferred when connected; other providers remain available after disconnect. Actual upstream response requires the user's Cloudflare token.
