# BusinessOS — n8n Credentials Setup Guide

## Overview

This guide documents all credentials required for the BusinessOS Telegram Automation system, where to configure them in n8n, and how to test each integration.

## Credential Types

### 1. Google Gemini API

**Purpose**: Intent classification, entity extraction, response generation

**Where to Get**:
1. Go to [Google AI Studio](https://aistudio.google.com/apikey)
2. Create a new API key
3. Copy the key

**n8n Configuration**:
1. In n8n, go to **Credentials** → **New Credential**
2. Search for "Google Generative AI" or "Gemini"
3. Select **Google Generative AI API**
4. Enter:
   - **API Key**: Your Gemini API key
5. Save with name: `Gemini API`

**Workflow Reference**: Used in `04-gemini-intent-classifier.json` → `Call Gemini API` node

**Test**: 
```bash
curl -X POST "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent?key=YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{"contents":[{"parts":[{"text":"Hello"}]}]}'
```

---

### 2. Telegram Bot API

**Purpose**: Receive customer messages (Telegram Trigger), send replies (Telegram node)

**One bot serves all four businesses.** The business is selected by the deep link the customer starts with (`/start kirana`, `/start stationery`, `/start clothing`, `/start gym`), never by which bot they messaged.

**Prerequisites**:
- A Telegram account
- A bot created with [@BotFather](https://t.me/BotFather) (`/newbot`)

**Required Credential**:

| Credential | Description | Where to Find |
|---|---|---|
| Bot token | `123456:ABC-DEF...` secret token for the bot | BotFather → `/mybots` → bot → API Token |

**n8n Configuration**:
1. In n8n, go to **Credentials** → **New Credential**
2. Select **Telegram API**
3. Paste the token from BotFather as **Access Token**
4. Save with name: `BusinessOS Telegram Bot`
5. Open the two Telegram nodes and select this credential:
   - `01-telegram-inbound-processing.json` → **Telegram Trigger**
   - `11-telegram-response-sender.json` → **Send Telegram Message**
6. If you re-import a workflow, re-select the credential — credential IDs are intentionally not stored in the JSON.

The token is used **only** by n8n's credential store. It is never placed in the workflow JSON, `.env`, or git.

**Webhook registration**: n8n registers the webhook automatically when workflow 01 is activated and `WEBHOOK_URL` / `N8N_BASE_URL` is reachable from Telegram. n8n 2.x must be reachable over public HTTPS (ngrok/Cloudflare Tunnel locally, Cloud Run/VM in production). Public Telegram traffic cannot reach `localhost`.

**Deep links** (replace `YOUR_BOT_USERNAME`):
```
https://t.me/YOUR_BOT_USERNAME?start=kirana
https://t.me/YOUR_BOT_USERNAME?start=stationery
https://t.me/YOUR_BOT_USERNAME?start=clothing
https://t.me/YOUR_BOT_USERNAME?start=gym
```

**Unknown or missing business selection**: the bot asks the user to choose a business and does **not** default to kirana.

**Test** (once the bot exists and workflow 01 is active):
```bash
# Replace TOKEN with the bot token — never commit this command with the real token
curl "https://api.telegram.org/botTOKEN/getMe"

# Deep-link a test message is done from a real Telegram client, not curl.
# To confirm the webhook is registered:
curl "https://api.telegram.org/botTOKEN/getWebhookInfo"
```

---

### 3. BusinessOS Backend API

**Purpose**: Authoritative catalogue, stock, prices, orders, membership operations

**Status**: NOT DEPLOYED (Anjali is building)

**Required Credentials**:

| Credential | Description |
|---|---|
| `BUSINESSOS_API_BASE_URL` | Cloud Run service URL (e.g., `https://businessos-xxxxx-uc.a.run.app/api`) |
| `BUSINESSOS_SERVICE_AUTH` | Service-to-service auth secret (generate: `openssl rand -hex 32`) |

**n8n Configuration**:
1. Create **Header Auth** credential:
   - Name: `BusinessOS Service Auth`
   - Header Name: `Authorization`
   - Header Value: `Bearer YOUR_SERVICE_AUTH_SECRET`

2. Store base URL in workflow variables or environment

**API Endpoints Used** (from `api-contract.md`):

| Method | Path | Purpose | Workflow |
|---|---|---|---|
| GET | `/health` | Health check | All |
| GET | `/api/businesses/{businessId}/catalogue` | Search products | 06, 07, 08, 09 |
| POST | `/api/businesses/{businessId}/orders/quote` | Create draft quote | 06, 07, 08 |
| POST | `/api/businesses/{businessId}/orders` | Commit confirmed order | 06, 07, 08 |
| GET | `/api/businesses/{businessId}/orders/{orderId}` | Get order status | 06, 07, 08 |
| POST | `/api/businesses/{businessId}/leads` | Create gym lead | 09 |
| GET | `/api/businesses/{businessId}/conversations/{customerChannelId}` | Get conversation state (future) | 03 |
| POST | `/api/businesses/{businessId}/conversations` | Update conversation state (future) | 13 |

**Test** (once deployed):
```bash
# Health check
curl https://your-cloud-run-url.a.run.app/health

# Catalogue search (requires auth)
curl -H "Authorization: Bearer YOUR_SERVICE_AUTH" \
  "https://your-cloud-run-url.a.run.app/api/businesses/demo-business-kirana-001/catalogue?q=rice"
```

---

### 4. Firebase / Firestore (Optional - Direct Access)

**Purpose**: Direct Firestore access for conversation state (if not via BusinessOS API)

**Status**: NOT CONFIGURED

**Required**: Firebase service account JSON with Firestore permissions

**n8n Configuration**: Use **Google Cloud Service Account** credential type

**Note**: Preferred approach is to route all Firestore access through BusinessOS API for authorization enforcement.

---

## Environment Variables (`.env`)

Create `.env` from `.env.example` and fill in:

```bash
cp .env.example .env
# Edit .env with actual values
```

**Required for Production**:
- `GEMINI_API_KEY`
- `BUSINESSOS_API_BASE_URL`
- `BUSINESSOS_SERVICE_AUTH`
- `N8N_ENCRYPTION_KEY` (generate: `openssl rand -hex 24`)
- `N8N_BASE_URL` (e.g., `http://localhost:5678` or your n8n host)
- `WEBHOOK_URL` (public HTTPS URL n8n registers with Telegram)
- The Telegram bot token, stored as an n8n credential — not in `.env`

**Development Only**:
- `MOCK_MODE=true` (deterministic intent mock; no Gemini call)
- `LOG_LEVEL=debug`

`WHATSAPP_*` variables are no longer read by any workflow. They stay commented out in `.env.example` in case a WhatsApp channel is added later.

---

## Credential Security Checklist

- [ ] Never commit `.env` or credential values to Git
- [ ] Never put the Telegram bot token in workflow JSON, docs, or chat
- [ ] Use n8n's built-in credential encryption (set `N8N_ENCRYPTION_KEY` before first start)
- [ ] Rotate the bot token with BotFather if it is ever exposed (`/revoke`)
- [ ] Use least-privilege service accounts for BusinessOS API
- [ ] Verify the Telegram webhook secret in production (n8n `telegramTrigger` supports a secret token)
- [ ] Use HTTPS for the n8n webhook URL (ngrok/Cloudflare Tunnel for local, Cloud Run for production)

---

## Credential Status Tracker

| Credential | Status | Configured in n8n? | Tested? | Notes |
|---|---|---|---|---|
| Telegram Bot Token | ⏳ Pending | ❌ | ❌ | Create bot with @BotFather |
| Gemini API Key | ⏳ Pending | ❌ | ❌ | Need from Google AI Studio |
| BusinessOS API Base URL | 🔴 Not Deployed | ❌ | ❌ | Anjali deploying to Cloud Run |
| BusinessOS Service Auth | 🔴 Not Generated | ❌ | ❌ | Generate after API deployed |
| N8N Encryption Key | 🟡 Generated | ❌ | ❌ | Generate before n8n start |
| Firebase Service Account | 🔴 Not Needed | ❌ | ❌ | Use BusinessOS API instead |

---

## Next Steps

1. **Yash**: Create the bot with @BotFather → add the token as a Telegram API credential in n8n
2. **Anjali**: Deploy BusinessOS API to Cloud Run → provide API URL and service auth
3. **Both**: Generate `N8N_ENCRYPTION_KEY`, expose n8n over HTTPS, activate workflows 01 and 11
4. **Test**: Run the 12 Telegram cases in [telegram-setup.md](./telegram-setup.md#test-checklist) against the real bot