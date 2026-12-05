# BusinessOS — Telegram Setup Guide

**Purpose:** Get the Telegram-powered BusinessOS running locally end-to-end.
**Audience:** First-time n8n user (owner). No n8n knowledge assumed.
**Prerequisites already done:** BotFather bot (`@BussinessOS_bot`) created, token entered into n8n credential "Telegram account", Gemini API key entered into n8n credential "Google Gemini(PaLM) Api account".

## What is where
- Workflow definitions: `integrations/n8n/workflows/01-…json` … `13-…json`
- Environment: `integrations/n8n/.env` (gitignored, never committed)
- Startup script: `scripts/start-businessos.ps1`
- Audit report: `docs/telegram-integration-audit.md`
- Live test results: `docs/telegram-live-test-report.md`
- Operations: `docs/telegram-operations.md`

## One-command startup

1. Open PowerShell in the repo folder (`C:\Users\Yash\OneDrive\Desktop\BusinessOS`).
2. Run:
   ```powershell
   .\scripts\start-businessos.ps1
   ```
3. The script will:
   - Verify ngrok is available.
   - Start (or reuse) the ngrok tunnel on port 5678 and show the public HTTPS URL.
   - Start n8n with `N8N_WEBHOOK_URL` and `N8N_EDITOR_BASE_URL` set to that public HTTPS URL.
   - Show the local editor URL, public HTTPS URL, Gemini mode, and bot username.
   - It never prints secrets and never kills unrelated processes.

## Where to click (n8n dashboard)

Open **http://localhost:5678** (or the public HTTPS URL).

### Confirm the Telegram credential is attached
1. In the left panel, go to **Credentials**.
2. Find **Telegram account**. Open it.
3. It should show the bot token (masked). Do not reveal it.
4. Open workflow **BUSINESSOS — Telegram Inbound Processing**.
5. Click the **Telegram Trigger** node → in the "Credential" dropdown, **Telegram account** must be selected.
6. Open workflow **BUSINESSOS — Telegram Response Sender**.
7. Click the **Send Telegram Message** node → **Telegram account** must be selected.

### Confirm the Gemini credential
1. In **Credentials**, find **Google Gemini(PaLM) Api account** (name may vary slightly).
2. Open it → the API key is stored (masked). Host `https://generativelanguage.googleapis.com` is used by the workflow.
3. Workflow **BUSINESSOS — Gemini Intent Classifier** calls it via `GEMINI_API_KEY` env var (set by the startup script from `.env`).

### Activate workflows
All 13 BusinessOS workflows should already be **Active** (toggle on in the top-right of each workflow). The obsolete **BUSINESSOS — WhatsApp Webhook Receiver** should be **Inactive**. Do not activate it.

### Telegram webhook (already registered)
The bot `@BussinessOS_bot` has its webhook set to:
```
https://aprowl-brenda-unhectic.ngrok-free.dev/webhook/8f4f0f2e-6a71-4f3d-9a4b-2f1c7d0e5b31/webhook
```
This is handled automatically by the startup script. You do not need to set it manually.

## Customer deep links

Share the bot `@BussinessOS_bot` and tell the customer to use:

- `/start` — choose a business (required first step)
- `/start kirana` — DukaanOS (grocery)
- `/start stationery` — StationeryOS
- `/start clothing` — ClothingOS
- `/start gym` — GymOS

A bare `/start` asks the customer to pick a business. Unknown businesses are rejected (never silently default to kirana).

## What happens when ngrok's URL changes

The Telegram webhook is tied to the ngrok domain. If the domain changes (e.g. a new ngrok session on the free tier):
1. Re-run `.\scripts\start-businessos.ps1` — it displays the new public HTTPS URL.
2. Update the Telegram webhook to the new URL:
   - In n8n, open **BUSINESSOS — Telegram Inbound Processing** → **Telegram Trigger**. n8n re-registers the webhook when the workflow is saved/activated.
   - Or via n8n CLI: `n8n export:workflow --id=telegram-inbound-processing` / re-import with the new webhookId.
3. The startup script prefers the existing reserved domain (`aprowl-brenda-unhectic.ngrok-free.dev`) so the webhook normally stays valid.

## Restart procedure
```powershell
.\scripts\start-businessos.ps1
```
It detects if n8n is already running and leaves it alone; otherwise starts it. If a previous ngrok tunnel exists it is reused.

## Credentials you must NOT share
- Telegram bot token (inside the n8n "Telegram account" credential).
- Gemini API key (inside the n8n "Google Gemini(PaLM) Api account" credential).
- n8n encryption key (in `%USERPROFILE%\.n8n\config`).
- `BUSINESSOS_SERVICE_AUTH` (placeholder in `.env` — restore from your backend config before using real orders).

None of these are in git.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| n8n won't start | Port 5678 in use by another process | Stop the other process, then re-run the script |
| Webhook 403 "Provided secret is not valid" | n8n webhook auth requirement on this instance | Open n8n dashboard → check Settings → Authentication and the Telegram Trigger node; see audit report blocker #1 |
| Bot doesn't reply | ngrok tunnel down or webhook URL wrong | Re-run startup script; confirm the public URL matches the Telegram webhook |
| Orders not saved | Simulated/demo mode only | Expected — orders are labeled "Simulated demo order" until a real backend is wired |
