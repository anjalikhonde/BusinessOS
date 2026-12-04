# BusinessOS — n8n API Integration Documentation

## Overview

This document maps every n8n workflow node that calls an external API, detailing the endpoint, request/response formats, authentication, and error handling. It serves as the integration contract between n8n workflows and the BusinessOS backend.

## API Base Configuration

| Setting | Value |
|---|---|
| Base URL | `{{ $credentials.BUSINESSOS_API_BASE_URL }}` or `process.env.BUSINESSOS_API_BASE_URL` |
| Auth Header | `Authorization: Bearer {{ $credentials.BUSINESSOS_SERVICE_AUTH }}` |
| Content-Type | `application/json` |
| Timeout | 30 seconds (configurable via `HTTP_TIMEOUT`) |
| Retries | 3 with exponential backoff (configurable via `MAX_RETRIES`, `RETRY_BACKOFF_BASE`) |

## Endpoint Reference

### 1. Health Check
**Used by**: All workflows (startup validation)

| Property | Value |
|---|---|
| Method | `GET` |
| Path | `/health` |
| Auth | None (public) |
| Response | `{ "status": "ok", "timestamp": "ISO8601", "version": "x.y.z" }` |

**n8n Implementation**: HTTP Request node in workflow initialization (optional)

---

### 2. Get Business by Phone Number ID
**Used by**: `03-business-customer-resolver.json` → Resolve Business & Customer

| Property | Value |
|---|---|
| Method | `GET` |
| Path | `/api/businesses/by-phone/{phoneNumberId}` |
| Auth | Service Auth |
| Path Param | `phoneNumberId` (string) — Meta WhatsApp Phone Number ID |
| Response (200) | ```json { "businessId": "string", "businessType": "kirana|stationery|clothing|gym", "businessName": "string", "phoneNumberId": "string", "active": true } ``` |
| Response (404) | `{ "error": { "code": "NOT_FOUND", "message": "Business not found for phone number" } }` |

**n8n Implementation**: 
```javascript
// In Resolve Business & Customer code node
const response = await $http.get(`${BASE_URL}/businesses/by-phone/${phoneNumberId}`, {
  headers: { Authorization: `Bearer ${SERVICE_AUTH}` }
});
```

**Mock Fallback**: Static mapping in workflow code (see workflow)

---

### 3. Find or Create Customer
**Used by**: `03-business-customer-resolver.json` → Resolve Business & Customer

| Property | Value |
|---|---|
| Method | `POST` |
| Path | `/api/businesses/{businessId}/customers/find-or-create` |
| Auth | Service Auth |
| Path Param | `businessId` |
| Request Body | ```json { "phoneE164": "+91XXXXXXXXXX", "name": "Optional name", "source": "whatsapp" } ``` |
| Response (200/201) | ```json { "customerId": "string", "phoneE164": "+91XXXXXXXXXX", "name": "string", "createdAt": "ISO8601", "isNew": boolean } ``` |

**n8n Implementation**: HTTP Request node after business resolution

**Mock Fallback**: Deterministic customerId from phone number in workflow code

---

### 4. Get Conversation State
**Used by**: `03-business-customer-resolver.json` → Fetch Conversation State

| Property | Value |
|---|---|
| Method | `GET` |
| Path | `/api/businesses/{businessId}/conversations/{customerPhone}` |
| Auth | Service Auth |
| Path Params | `businessId`, `customerPhone` (E.164 format) |
| Response (200) | ```json { "businessId": "string", "customerPhone": "+91XXXXXXXXXX", "conversationState": "IDLE|COLLECTING_ITEMS|AWAITING_CONFIRMATION|...", "intent": "string|null", "draftQuoteId": "string|null", "collectedItems": [], "missingInformation": [], "lastProcessedMessageId": "string|null", "updatedAt": "ISO8601" } ``` |
| Response (404) | Returns empty/new state (create if not exists) |

**n8n Implementation**: HTTP Request node

**Mock Fallback**: In-memory `Map` in `global.conversationStore`

---

### 5. Update Conversation State
**Used by**: `02-message-normalizer.json`, `11-whatsapp-response-sender.json`, module workflows

| Property | Value |
|---|---|
| Method | `POST` / `PATCH` |
| Path | `/api/businesses/{businessId}/conversations` |
| Auth | Service Auth |
| Request Body | ```json { "customerPhone": "+91XXXXXXXXXX", "conversationState": "AWAITING_CONFIRMATION", "intent": "create_order", "draftQuoteId": "quote-123", "collectedItems": [...], "missingInformation": [], "lastProcessedMessageId": "wamid.xxx" } ``` |
| Response (200) | Updated state object |

**n8n Implementation**: HTTP Request node (fire-and-forget or await)

**Mock Fallback**: Updates `global.conversationStore` Map

---

### 6. Search Catalogue
**Used by**: `06-dukaan-order-workflow.json`, `07-stationery-order-workflow.json`, `08-clothing-order-workflow.json`, `09-gym-enquiry-workflow.json`

| Property | Value |
|---|---|
| Method | `GET` |
| Path | `/api/businesses/{businessId}/catalogue` |
| Auth | Service Auth |
| Query Params | `q` (search query), `category` (optional), `activeOnly=true` |
| Response (200) | ```json { "products": [ { "productId": "string", "name": "string", "brand": "string", "category": "string", "unit": "string", "pricePaise": number, "stockQuantity": number, "searchAliases": ["string"], "variants": [ { "variantId": "string", "size": "string", "colour": "string", "pricePaise": number, "stockQuantity": number } ] } ] } ``` |

**Module-Specific Notes**:
- **Kirana/Stationery**: No variants, single price/stock per product
- **Clothing**: Must include variants with size/colour, variant-level stock
- **Gym**: Returns plans, not products (`/api/businesses/{businessId}/plans`)

**n8n Implementation**: HTTP Request node with query parameter from extracted items

**Mock Fallback**: Embedded demo data arrays in each module workflow

---

### 7. Create Draft Quote
**Used by**: Module workflows (06, 07, 08) — when items resolved, before confirmation

| Property | Value |
|---|---|
| Method | `POST` |
| Path | `/api/businesses/{businessId}/orders/quote` |
| Auth | Service Auth |
| Request Body | ```json { "channel": "whatsapp", "customer": { "phone": "+91XXXXXXXXXX" }, "items": [ { "productId": "string", "variantId": "string|null", "quantity": number, "unit": "string" } ] } ``` |
| Response (200) | ```json { "quoteId": "string", "items": [ { "productId": "string", "productName": "string", "variantId": "string|null", "size": "string|null", "colour": "string|null", "quantity": number, "unit": "string", "unitPricePaise": number, "lineTotalPaise": number, "availableStock": number, "inStock": boolean } ], "subtotalPaise": number, "totalPaise": number, "validUntil": "ISO8601", "clarificationsRequired": [ { "productId": "string", "reason": "ambiguous|out_of_stock|missing_variant", "message": "string", "options": [] } ] } ``` |

**n8n Implementation**: HTTP Request node after catalogue resolution

**Mock Fallback**: Workflow computes quote locally from demo data

---

### 8. Commit Confirmed Order
**Used by**: Module workflows (06, 07, 08) — on customer confirmation

| Property | Value |
|---|---|
| Method | `POST` |
| Path | `/api/businesses/{businessId}/orders` |
| Auth | Service Auth |
| Request Body | ```json { "quoteId": "string", "customerConfirmation": true, "idempotencyKey": "wamid.xxx", "fulfilment": { "method": "pickup|delivery", "address": "string|null" } } ``` |
| Response (201) | ```json { "orderId": "string", "quoteId": "string", "status": "confirmed", "items": [...], "totalPaise": number, "fulfilment": { "method": "pickup", "address": null }, "createdAt": "ISO8601", "estimatedReadyAt": "ISO8601|null" } ``` |
| Response (409) | Stock changed / price changed — requires re-confirmation |
| Response (400) | Invalid quote / expired / already committed |

**Idempotency**: Use `providerMessageId` (Meta wamid) as `idempotencyKey` to prevent duplicate orders on webhook retry.

**n8n Implementation**: HTTP Request node in commit path (only when `customerConfirmation === true`)

**Mock Fallback**: Generates mock orderId, updates conversation state to `ORDER_CONFIRMED`

---

### 9. Get Order Status
**Used by**: Module workflows (06, 07, 08) — for `order_status` intent

| Property | Value |
|---|---|
| Method | `GET` |
| Path | `/api/businesses/{businessId}/orders/{orderId}` |
| Auth | Service Auth |
| Response (200) | ```json { "orderId": "string", "status": "draft|awaiting_confirmation|confirmed|preparing|ready|completed|cancelled", "items": [...], "totalPaise": number, "fulfilment": {...}, "createdAt": "ISO8601", "updatedAt": "ISO8601", "statusHistory": [ { "status": "string", "timestamp": "ISO8601" } ] } ``` |

**n8n Implementation**: HTTP Request node for order_status intent

---

### 10. Get Gym Plans
**Used by**: `09-gym-enquiry-workflow.json`

| Property | Value |
|---|---|
| Method | `GET` |
| Path | `/api/businesses/{businessId}/plans` |
| Auth | Service Auth |
| Query Params | `activeOnly=true` |
| Response (200) | ```json { "plans": [ { "planId": "string", "name": "string", "durationValue": number, "durationUnit": "day|week|month|year", "pricePaise": number, "currency": "INR", "benefits": ["string"], "active": boolean } ] } ``` |

---

### 11. Create Gym Lead / Membership Enquiry
**Used by**: `09-gym-enquiry-workflow.json` — when customer provides name/phone

| Property | Value |
|---|---|
| Method | `POST` |
| Path | `/api/businesses/{businessId}/leads` |
| Auth | Service Auth |
| Request Body | ```json { "channel": "whatsapp", "customer": { "phone": "+91XXXXXXXXXX", "name": "string" }, "planId": "string", "status": "pending" } ``` |
| Response (201) | ```json { "leadId": "string", "planId": "string", "status": "pending", "createdAt": "ISO8601" } ``` |

---

### 12. WhatsApp Cloud API — Send Message
**Used by**: `11-whatsapp-response-sender.json` → Send WhatsApp Response

| Property | Value |
|---|---|
| Method | `POST` |
| URL | `https://graph.facebook.com/{WHATSAPP_API_VERSION}/{WHATSAPP_PHONE_NUMBER_ID}/messages` |
| Auth | `Authorization: Bearer {WHATSAPP_ACCESS_TOKEN}` |
| Request Body (Text) | ```json { "messaging_product": "whatsapp", "to": "91XXXXXXXXXX", "type": "text", "text": { "body": "Response text here" } } ``` |
| Request Body (Interactive Buttons) | ```json { "messaging_product": "whatsapp", "to": "91XXXXXXXXXX", "type": "interactive", "interactive": { "type": "button", "body": { "text": "Choose an option:" }, "action": { "buttons": [ { "type": "reply", "reply": { "id": "opt_1", "title": "Option 1" } } ] } } } ``` |
| Request Body (Interactive List) | ```json { "messaging_product": "whatsapp", "to": "91XXXXXXXXXX", "type": "interactive", "interactive": { "type": "list", "body": { "text": "Select a plan:" }, "action": { "button": "View Plans", "sections": [ { "title": "Membership Plans", "rows": [ { "id": "plan_1", "title": "Monthly", "description": "₹1,200/month" } ] } ] } } } ``` |
| Response (200) | ```json { "messaging_product": "whatsapp", "contacts": [{ "input": "91XXXXXXXXXX", "wa_id": "91XXXXXXXXXX" }], "messages": [{ "id": "wamid.xxx" }] } ``` |

**Rate Limits**: 80 messages/second per phone number (Meta limit)

**n8n Implementation**: HTTP Request node in `11-whatsapp-response-sender.json`

---

## Error Handling Contract

### Standard Error Response (All BusinessOS Endpoints)

```json
{
  "error": {
    "code": "VALIDATION_ERROR|NOT_FOUND|UNAUTHORIZED|CONFLICT|RATE_LIMITED|INTERNAL_ERROR",
    "message": "Human-readable explanation",
    "requestId": "req-xxx",
    "details": {}
  }
}
```

### HTTP Status Codes

| Code | Meaning | Retry? |
|---|---|---|
| 200 | Success | No |
| 201 | Created | No |
| 400 | Bad Request (validation) | No |
| 401 | Unauthorized (bad token) | No — fix credentials |
| 403 | Forbidden (no permission) | No |
| 404 | Not Found | No |
| 409 | Conflict (stock/price changed) | No — re-quote needed |
| 422 | Unprocessable (business rule) | No |
| 429 | Rate Limited | **Yes** — exponential backoff |
| 500 | Internal Server Error | **Yes** — exponential backoff |
| 502/503/504 | Gateway/Service Unavailable | **Yes** — exponential backoff |

### n8n Error Handling Pattern

```javascript
// In Code nodes calling HTTP Request
try {
  const response = await $http.post(url, body, { headers });
  if (response.status >= 400) {
    throw new Error(`HTTP ${response.status}: ${response.body?.error?.message || 'Unknown error'}`);
  }
  return response.body;
} catch (error) {
  // Classify and rethrow for Error Handler workflow
  throw { ...error, workflowName: 'module-name', retryCount: 0 };
}
```

---

## Integration Testing Checklist

### Pre-Deployment (Mock Mode)
- [ ] All workflows load without errors in n8n
- [ ] Webhook receiver responds to GET challenge
- [ ] Message normalizer deduplicates correctly
- [ ] Business resolver maps phoneNumberId → business
- [ ] Gemini classifier returns valid JSON (fallback works)
- [ ] Router dispatches to correct module workflow
- [ ] Each module workflow handles: search, price, stock, order, clarification
- [ ] Confirmation handler parses Yes/No in multiple languages
- [ ] Response sender logs mock messages
- [ ] Error handler classifies errors correctly

### Post-Deployment (Production)
- [ ] Meta webhook verification succeeds
- [ ] Real WhatsApp message received → processed → response sent
- [ ] Gemini API returns structured intent (confidence > 0.7)
- [ ] BusinessOS API returns catalogue data
- [ ] Quote created → confirmed → order committed
- [ ] Duplicate webhook delivery → no duplicate order
- [ ] Stock/price change at commit → proper 409 handling
- [ ] Rate limit (429) → retry with backoff
- [ ] Auth failure (401) → alert, no retry

---

## Version History

| Version | Date | Changes |
|---|---|---|
| 1.0 | 2026-12-04 | Initial API contract for MVP |