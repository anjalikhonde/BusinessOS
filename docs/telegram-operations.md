# BusinessOS — Telegram Operations

**Purpose:** Day-to-day operation and maintenance of the Telegram integration.
**Date:** 2026-12-05

## Architecture (summary)

Telegram customer → Telegram Trigger (wf 01) → Normalize (wf 01 Code) → Message Normalizer (wf 02) → Business/Customer Resolver (wf 03) → Gemini Intent Classifier (wf 04) → Business Router (wf 05) → Business module (wf 06–09) → Confirmation Handler (wf 10) → Telegram Response Sender (wf 11) → Customer.

Conversation state / dedupe / business selection: wf 13 Conversation State Store (n8n static data).

## Startup (one command)

```powershell
# From the repo root:
.\scripts\start-businessos.ps1
```

What it does:
1. Verifies ngrok is available.
2. Starts or reuses the ngrok tunnel on port 5678 (reuses existing reserved domain `aprowl-brenda-unhectic.ngrok-free.dev` so the Telegram webhook stays valid).
3. Displays the public HTTPS URL.
4. Starts n8n with `N8N_WEBHOOK_URL`, `N8N_EDITOR_BASE_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `MOCK_MODE` set in the n8n process environment only.
5. Never prints secrets; never kills unrelated processes; leaves an already-running n8n alone.

## Shutdown
- n8n: stop the `n8n start` node process (or close its window). The database in `%USERPROFILE%\.n8n\database.sqlite` is preserved.
- ngrok: leave running (it is reused across restarts). To stop: close the ngrok window or stop the `ngrok` process.

## Backups
Before any change affecting n8n data, back up `%USERPROFILE%\.n8n\database.sqlite`, `database.sqlite-wal`, `database.sqlite-shm`, and `config`.
Backups taken during this work:
- `C:\Users\Yash\.n8n\backups\20261205-071520\` (database + config, before workflow import)
- Previous: `C:\Users\Yash\.n8n\database.sqlite.bak-20261205-064655` and `database.sqlite-wal.bak-20261205-064655`

## Credential management (n8n dashboard, http://localhost:5678)
- **Telegram account** (type `telegramApi`): attached to wf 01 Telegram Trigger and wf 11 Send Telegram Message. Do not delete or recreate.
- **Google Gemini(PaLM) Api account** (type `googlePalmApi`): key used via `GEMINI_API_KEY` env var. Do not duplicate.

Never paste secret values into chat, code, or git. `.env` is gitignored; `.env.example` holds placeholders only.

## Workflow activation rules
- All 13 BusinessOS workflows must be **Active**.
- The obsolete **BUSINESSOS — WhatsApp Webhook Receiver** (`whatsapp-webhook-receiver`) must remain **Inactive** and must not be re-activated.
- The sender workflow id `whatsapp-response-sender` is intentionally preserved (7 workflows Execute-Workflow-reference it). Do not rename.

## When ngrok's URL changes
1. Re-run `.\scripts\start-businessos.ps1` — it shows the new public HTTPS URL.
2. Update the Telegram webhook to the new URL via the Telegram Trigger node in n8n (re-save/activate wf 01 re-registers the webhook), or re-import the workflow.
3. The script prefers the reserved domain, so the URL normally stays stable.

## If n8n needs to be restarted
Re-run `.\scripts\start-businessos.ps1`. It detects a running n8n and leaves it alone; otherwise starts it with the correct webhook environment. The database and credentials are preserved.

## Webhook 403 blocker (operational)
External POSTs to the Telegram webhook return HTTP 403 `{"message":"Provided secret is not valid"}`. This was reproduced on plain `n8n start` (pre-existing on this instance).

**Owner action:** Log into n8n (http://localhost:5678) and investigate:
1. Dashboard → Settings → Authentication — check whether webhook calls require authentication.
2. Workflow **BUSINESSOS — Telegram Inbound Processing** → **Telegram Trigger** node — confirm the webhook path and credential.
3. Once cleared, send `/start` to `@BussinessOS_bot` and confirm a reply arrives.

The engineer cannot resolve this without the n8n login credentials.

## Simulated behavior (do not mistake for real)
- All orders (DukaanOS/StationeryOS/ClothingOS) are **mock/simulated** and explicitly labeled "Simulated demo order (not saved to a database yet)".
- Gym lead capture is simulated.
- When the backend is ready, set `BUSINESSOS_API_BASE_URL` and `BUSINESSOS_SERVICE_AUTH` in `integrations/n8n/.env` and wire real commits in wf 06–09; replace static state (wf 13) with durable storage.

## Customer commands
- `/start` — choose a business
- `/start kirana | stationery | clothing | gym` — open a business directly
- `Yes / No / Haan / Nahi / Confirm / Cancel` — confirm or cancel a pending order
- Clothing: include size and colour, e.g. `2 kurtis size M in blue`

## Files
- `scripts/start-businessos.ps1` — one-command startup
- `integrations/n8n/.env` — runtime env (gitignored)
- `integrations/n8n/.env.example` — template with placeholders
- `integrations/n8n/workflows/*.json` — the 13 workflows
- `docs/telegram-integration-audit.md` — full audit
- `docs/telegram-live-test-report.md` — live test record (owner to complete)
- `docs/telegram-operations.md` — this file
