# Telegram inbound release and activation checklist

Scope: FIX-01A–D and FIX-04A–B. Incoming commands are separate from outgoing calendar reminders and curator bots. This document describes release gates, not evidence that a release or activation has occurred.

## 1. Dark release (no new inbound commands)

- Require all five CI workflows green for the exact final PR head, including real Auth/Firestore emulator tests and populated browser navigation. Review actual light/dark screenshots of settings and all changed modal states. Record the SHA and review evidence.
- Inspect the production Vercel configuration without printing secret values. Keep both BUDGET_TELEGRAM_PAIRING_ENABLED and BUDGET_TELEGRAM_COMMANDS_ENABLED absent or false. Do not copy production secrets into previews.
- Publish through Git main only after acceptance. Verify Vercel READY, production alias and exact Git merge SHA; verify all four legacy routes return HTTP 410 without accessing the old queue.
- Existing already-open clients must reload. Do not assume disabling the legacy routes stops direct polling by old clients. Do not replay old queue entries or erase receipt records.
- Verify outgoing notification and background reminder behavior separately. No writes to real household finances for QA.

## 2. Separate activation gate

Required production configuration names:
- BUDGET_FIREBASE_SERVICE_ACCOUNT (existing server credential, project budg-1d5e0)
- BUDGET_TELEGRAM_INBOUND_BOT_ID (numeric bot ID)
- BUDGET_TELEGRAM_INBOUND_BOT_USERNAME (without @)
- BUDGET_TELEGRAM_INBOUND_SECRET (random secret, 32–256 characters A–Z/a–z/0–9/_/-)
- BUDGET_TELEGRAM_PAIRING_ENABLED
- BUDGET_TELEGRAM_COMMANDS_ENABLED

The handler is production-only. A preview is not a valid test of activation. The owner must approve a dedicated Budget inbound bot and an isolated live QA family/account scope before live writes. Never replace the curator webhook or existing outbound/reminder credentials. Obtain the bot identity from Telegram getMe using the dedicated bot token in a trusted environment; verify ID and username and inspect existing webhook ownership before registering anything. Do not place the bot token, secret, link codes or Firebase credential in Git, chat, logs or screenshots. The incoming endpoint does not need the bot token in its runtime; webhook setup is separate.

After a confirmed dark release, configure pairing only (commands remain false), register the dedicated bot webhook at https://budget-omega-jade.vercel.app/api/telegram-inbound?mode=webhook with the exact secret and message updates only, and verify webhook metadata and real pairing/revocation. Do not discard pending updates or change an existing webhook without explicit review. Check unauthenticated/forged requests fail closed. Use fresh link codes; never reuse old queue entries. A successful pairing or a displayed server flag does not prove command delivery.

Enable commands only after explicit activation approval and successful isolated pairing checks. Keep configuration changes and their deployment provenance recorded. Verify in the approved isolated live scope: one expense with kopecks, one income, one shopping item, correct account/family attribution, one receipt and record per message, denied invalid/foreign commands, revoke, no changes to unrelated records. Emulator tests provide deterministic duplicate replay evidence; do not manufacture a duplicate by sending a different Telegram message. Verify outgoing reminders with the app closed. Document observed results without real family financial details. The current command grammar requires explicit financial categories; transfers, savings and matched mandatory payments stay in Budget.

## 3. Stop / rollback

If delivery, ownership, persistence or UI checks fail, disable both inbound flags using the approved production configuration workflow and verify the resulting deployment. Disable/remove the dedicated webhook only after checking ownership; never touch curator or outgoing reminder webhooks. Preserve receipts and existing records. Do not roll back to the vulnerable pre-containment baseline. If a code rollback is necessary, select a verified containment-only revision via Git and recheck all release gates, including legacy HTTP 410. Old clients must reload. A safe rollback target and its deployment ID must be confirmed before activation.

## Evidence record

Record: PR head SHA, five workflow conclusions and run IDs, screenshot review coverage, main merge SHA, Vercel deployment ID and alias, disabled flag smoke, approval for isolated live scope, bot identity verification (no token), webhook check, pairing check, command checks and reminder check. Missing or red gates remain OPEN. Do not describe the feature as live merely because code was merged.
