# BusinessOS — WhatsApp Integration Runbook

> **Superseded (channel layer only).** The n8n workflows now use Telegram. See
> [`integrations/n8n/docs/telegram-setup.md`](../integrations/n8n/docs/telegram-setup.md)
> for the current channel, credentials and test checklist. The responsibility
> split and backend contract below still apply, with Telegram replacing Meta as
> the transport. This file is kept as the WhatsApp reference in case a second
> channel is added.

## 1. Components

- Meta WhatsApp Business Cloud API: customer messaging and provider webhooks.
- n8n: conversation orchestration, retries and routing.
- Gemini API: intent extraction and natural-language response assistance.
- BusinessOS API: authoritative catalogue, stock, prices, orders and membership records.
- Firestore: persistent business and workflow data.

## 2. Recommended responsibility split

**n8n owns:** workflow steps, routing, wait/confirmation state, provider send actions and retry orchestration.

**Gemini owns:** interpreting unstructured text into candidate structured fields and drafting clear replies.

**BusinessOS API owns:** product resolution, current prices, stock checks, order creation, membership state and authorization.

Do not let Gemini directly write Firestore or independently confirm a transaction.

## 3. Kirana MVP conversation

1. Customer sends a grocery list.
2. Workflow identifies the customer and resolves the destination business/phone number mapping.
3. Gemini extracts candidate items and quantities.
4. API resolves product matches and verifies current stock/prices.
5. Workflow asks follow-up questions for ambiguous/unavailable items.
6. Workflow sends a clear itemised summary and asks for explicit confirmation.
7. On confirmation, API revalidates and creates the order with an idempotency key.
8. Workflow sends the order ID and current status returned by the API.

## 4. Other workspace journeys

- **Stationery:** item, brand/specification if relevant, quantity and bulk-order details.
- **Clothing:** product, size, colour, quantity; ask for missing variant details; verify variant-level stock.
- **Gym:** plan enquiry, duration, visit/trial interest and contact details; create a lead or pending enrolment, not a paid membership without verified payment/owner action.

## 5. Internal event shape

Normalize provider-specific payloads before workflow logic:

```json
{
  "provider": "whatsapp",
  "providerMessageId": "wamid...",
  "businessPhoneNumberId": "meta-phone-number-id",
  "from": "+91XXXXXXXXXX",
  "messageType": "text",
  "text": "Need 2 kg rice",
  "receivedAt": "ISO-8601 timestamp"
}
```

Do not use this example as a substitute for parsing the actual Meta webhook payload.

## 6. Safety and correctness rules

- Obtain and respect WhatsApp opt-in and applicable messaging-window/template requirements.
- Use approved message templates where required by Meta policy.
- Never expose API keys or access tokens in workflow output, browser code or logs.
- Deduplicate inbound provider events.
- Make order creation idempotent.
- Recheck stock and price at commit time.
- Require explicit confirmation before committing an order.
- Do not infer payment from a customer saying “paid” or sending an unverified screenshot.
- Provide human handoff for complaints, uncertain product matches and failed transactions.
- Keep message retention minimal and document deletion behavior.

## 7. Failure handling

| Failure | Behavior |
|---|---|
| Gemini timeout / invalid structure | Retry safely once; then ask a deterministic clarification or hand off |
| Product not found | Ask customer to choose or clarify |
| Stock changed | Refresh quote and ask customer to reconfirm |
| Duplicate webhook | Do not process twice |
| API unavailable | Do not claim order success; retry with bounded backoff |
| WhatsApp send rejected | Record error and retry only when appropriate |
| Customer stops responding | Expire draft after configured timeout; do not create order |

## 8. Go-live checklist

- [ ] Meta business/app and WhatsApp number configured.
- [ ] Webhook callback URL is HTTPS and publicly reachable.
- [ ] Webhook verification token is configured as a secret.
- [ ] Inbound event authenticity is verified.
- [ ] Outbound access token and phone number ID are stored securely.
- [ ] Test messages work in the configured environment.
- [ ] Opt-in, templates and messaging-window behavior are understood.
- [ ] Duplicate-event and retry tests pass.
- [ ] A customer can complete one end-to-end confirmed kirana order.
