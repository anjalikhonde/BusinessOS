# BusinessOS — n8n Credentials Setup Guide

## Overview

This guide documents all credentials required for the BusinessOS WhatsApp Automation system, where to configure them in n8n, and how to test each integration.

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

### 2. Meta WhatsApp Cloud API

**Purpose**: Send/receive WhatsApp messages, webhook verification

**Prerequisites** (BLOCKED - Yash is setting up):
- Meta Developer Account
- WhatsApp Business Account (WABA)
- Verified phone number
- App approved for WhatsApp Business API

**Required Credentials**:

| Credential | Description | Where to Find |
|---|---|---|
| `WHATSAPP_ACCESS_TOKEN` | Bearer token for API calls (24hr or permanent) | Meta Developer Console → WhatsApp → API Setup |
| `WHATSAPP_PHONE_NUMBER_ID` | Numeric ID of the WhatsApp phone number | Meta Developer Console → WhatsApp → Configuration |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | WABA ID | Meta Developer Console → WhatsApp → Configuration |
| `META_APP_SECRET` | App secret for webhook signature verification | Meta Developer Console → Settings → Basic |
| `WHATSAPP_VERIFY_TOKEN` | Custom string for webhook verification challenge | **You define this** (e.g., `businessos-webhook-verify-2026`) |

**n8n Configuration**:

Since n8n doesn't have a built-in "WhatsApp Cloud API" credential type, store these as **individual credentials** or use the **Header Auth** credential type:

1. **WhatsApp Access Token** (Header Auth):
   - Name: `WhatsApp Access Token`
   - Type: Header Auth
   - Header Name: `Authorization`
   - Header Value: `Bearer YOUR_ACCESS_TOKEN`

2. **WhatsApp Config** (Static credentials - store in n8n's workflow variables or a config workflow):
   - Phone Number ID: `WHATSAPP_PHONE_NUMBER_ID`
   - Business Account ID: `WHATSAPP_BUSINESS_ACCOUNT_ID`
   - Verify Token: `WHATSAPP_VERIFY_TOKEN`
   - App Secret: `META_APP_SECRET`

**Alternative**: Create a custom n8n credential type or use environment variables loaded at startup.

**Workflow References**:
- `01-whatsapp-webhook-receiver.json`: Uses `WHATSAPP_VERIFY_TOKEN` for GET verification
- `11-whatsapp-response-sender.json`: Uses `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` for outbound

**Test** (once credentials available):
```bash
# Verify webhook
curl -X GET "https://your-ngrok-url/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=YOUR_VERIFY_TOKEN&hub.challenge=test123"

# Send test message
curl -X POST "https://graph.facebook.com/v20.0/YOUR_PHONE_NUMBER_ID/messages" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"messaging_product":"whatsapp","to":"91XXXXXXXXXX","type":"text","text":{"body":"Test from BusinessOS"}}'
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
| GET | `/api/businesses/{businessId}/conversations/{phone}` | Get conversation state | 03 |
| POST | `/api/businesses/{businessId}/conversations` | Update conversation state | 02, 11 |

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
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_BUSINESS_ACCOUNT_ID`
- `META_APP_SECRET`
- `WHATSAPP_VERIFY_TOKEN`
- `BUSINESSOS_API_BASE_URL`
- `BUSINESSOS_SERVICE_AUTH`
- `N8N_ENCRYPTION_KEY` (generate: `openssl rand -hex 24`)
- `N8N_BASE_URL` (e.g., `http://localhost:5678` or your n8n host)

**Development Only**:
- `MOCK_MODE=true`
- `LOG_LEVEL=debug`

---

## Credential Security Checklist

- [ ] Never commit `.env` or credential values to Git
- [ ] Use n8n's built-in credential encryption (set `N8N_ENCRYPTION_KEY` before first start)
- [ ] Rotate WhatsApp access tokens regularly (Meta expires them)
- [ ] Use least-privilege service accounts for BusinessOS API
- [ ] Store Meta App Secret securely — never in workflow JSON
- [ ] Verify webhook signature in production (implement in `01-whatsapp-webhook-receiver.json`)
- [ ] Use HTTPS for webhook callback URL (ngrok for local, Cloud Run for production)

---

## Credential Status Tracker

| Credential | Status | Configured in n8n? | Tested? | Notes |
|---|---|---|---|---|
| Gemini API Key | ⏳ Pending | ❌ | ❌ | Need from Google AI Studio |
| WhatsApp Access Token | 🔴 Blocked | ❌ | ❌ | Yash setting up Meta account |
| WhatsApp Phone Number ID | 🔴 Blocked | ❌ | ❌ | Yash setting up Meta account |
| WhatsApp Business Account ID | 🔴 Blocked | ❌ | ❌ | Yash setting up Meta account |
| Meta App Secret | 🔴 Blocked | ❌ | ❌ | Yash setting up Meta account |
| WhatsApp Verify Token | 🟡 Defined | ❌ | ❌ | Define custom string |
| BusinessOS API Base URL | 🔴 Not Deployed | ❌ | ❌ | Anjali deploying to Cloud Run |
| BusinessOS Service Auth | 🔴 Not Generated | ❌ | ❌ | Generate after API deployed |
| N8N Encryption Key | 🟡 Generated | ❌ | ❌ | Generate before n8n start |
| Firebase Service Account | 🔴 Not Needed | ❌ | ❌ | Use BusinessOS API instead |

---

## Next Steps

1. **Yash**: Complete Meta Developer account setup → provide WhatsApp credentials
2. **Anjali**: Deploy BusinessOS API to Cloud Run → provide API URL and service auth
3. **Both**: Generate `N8N_ENCRYPTION_KEY` and configure all credentials in n8n
4. **Test**: Run Stage A mock tests → Stage B Gemini tests → Stage C Meta integration tests