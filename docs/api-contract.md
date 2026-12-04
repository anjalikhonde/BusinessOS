# BusinessOS — Minimal API Contract

The paths below are proposed contracts for the MVP, not verified live endpoints. Keep one canonical contract and update this file when routes are implemented.

## 1. Conventions

- Base path: `/api`
- Content type: `application/json`
- Protected routes: `Authorization: Bearer <Firebase ID token>`
- All business-scoped routes require backend membership validation.
- Amounts are integer paise (`amountPaise`).
- Dates use ISO 8601; persisted timestamps should use server timestamps.
- Use consistent error shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A human-readable explanation",
    "requestId": "request-id"
  }
}
```

## 2. Core endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Runtime health check |
| GET | `/api/me` | Current user and memberships |
| POST | `/api/businesses` | Create business and owner membership |
| GET | `/api/businesses/{businessId}` | Read business profile |
| PATCH | `/api/businesses/{businessId}` | Update permitted settings |
| GET | `/api/businesses/{businessId}/catalogue` | Search active catalogue |
| POST | `/api/businesses/{businessId}/orders/quote` | Resolve items and create/update draft quote |
| POST | `/api/businesses/{businessId}/orders` | Commit confirmed order |
| GET | `/api/businesses/{businessId}/orders/{orderId}` | Read order |
| POST | `/api/businesses/{businessId}/assistant` | Ask AI using authorized business context |
| POST | `/api/webhooks/whatsapp` | WhatsApp webhook receiver, if Cloud Run receives provider events |
| GET | `/api/webhooks/whatsapp` | Meta webhook verification challenge, if Cloud Run receives provider events |

## 3. Quote request example

```json
{
  "channel": "whatsapp",
  "customer": {
    "phone": "+91XXXXXXXXXX"
  },
  "items": [
    {
      "query": "rice",
      "quantity": 2,
      "unit": "kg"
    }
  ]
}
```

Response should contain resolved catalogue matches, verified availability, unit price, line total and any clarification required. If multiple products match, return choices instead of guessing.

## 4. Commit order request example

```json
{
  "quoteId": "quote-id",
  "customerConfirmation": true,
  "idempotencyKey": "provider-message-or-conversation-action-id",
  "fulfilment": {
    "method": "pickup"
  }
}
```

The backend must:
1. Verify business membership and role.
2. Verify the quote belongs to that business and is still valid.
3. Re-read current price and stock.
4. Recalculate totals.
5. Persist order and stock changes consistently.
6. Return the committed order ID and status.

## 5. WhatsApp webhook contract

- Verify the initial Meta challenge.
- Verify authenticity of inbound requests according to Meta's current webhook guidance.
- Parse provider payload into an internal event format.
- Deduplicate using provider message/event ID.
- Acknowledge quickly; perform longer work asynchronously through n8n or a queued workflow.
- Return success only when the event is safely accepted for processing.

## 6. AI assistant contract

Input should include the user's question and a narrowly scoped business context identifier. The backend derives tenant access from the token. Do not accept arbitrary database queries or client-provided raw Firestore paths.

The response should distinguish facts from suggestions and include the relevant reporting period. If source data is missing, say so rather than inventing a figure.
