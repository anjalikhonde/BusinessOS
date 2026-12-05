# BusinessOS — Telegram Setup & Migration Guide

The n8n layer now talks to Telegram instead of WhatsApp. One bot serves all four
businesses; which business a chat belongs to comes from the deep link the
customer used, not from the bot.

## What changed

| Before (WhatsApp) | After (Telegram) |
|---|---|
| Meta Cloud API webhook (GET verify + POST) | n8n Telegram Trigger on an activated workflow |
| Business chosen by phone-number ID | Business chosen by `/start <slug>` deep link, stored per chat |
| Customer identity = phone number | `customerId = "{businessId}:telegram:{chatId}"`, phone optional |
| `wamid.*` message IDs | `update_id` for dedupe, `message.chat.id` for sending |
| In-memory state (`global`) and global dedupe set | Workflow 13, n8n static data (survives restarts) |
| Markdown-formatted replies | Plain-text replies (`parse_mode` unset, attribution off) |

Workflow files renamed: `01-whatsapp-webhook-receiver.json` →
`01-telegram-inbound-processing.json`, `11-whatsapp-response-sender.json` →
`11-telegram-response-sender.json`. Workflow IDs are preserved except 01
(`telegram-inbound-processing`); 11 keeps `whatsapp-response-sender` because
05–10 and 12 reference that ID.

## 1. Create the bot

1. Open [@BotFather](https://t.me/BotFather) in Telegram.
2. `/newbot`, pick a name and a username ending in `bot`.
3. Copy the token. Do not paste it into any file in this repo, a chat, or a commit.

## 2. Expose n8n over HTTPS

Telegram delivers updates to a public URL. Local n8n needs a tunnel:

```bash
ngrok http 5678
# or: cloudflared tunnel --url http://localhost:5678
```

Set the public URL as `WEBHOOK_URL` before starting n8n (production: your real
domain). Telegram will refuse to register a webhook pointing at localhost.

## 3. Add the credential in n8n

1. **Credentials → New Credential → Telegram API**.
2. Paste the token as **Access Token**, name it `BusinessOS Telegram Bot`, save.
3. Open workflow **01 Telegram Inbound Processing**, select that credential on
   **Telegram Trigger**.
4. Open workflow **11 Telegram Response Sender**, select the same credential on
   **Send Telegram Message**.
5. Save both workflows. Credential IDs are intentionally not in the JSON, so a
   re-import means re-selecting the credential.

## 4. Import the workflows

Import in numeric order (01 → 13) so Execute Workflow references resolve:

```
n8n import:workflow --input=integrations/n8n/workflows
# or, in the UI: Workflows → ⋯ → Import from File, one file at a time
```

Then:

1. Confirm the Telegram credential on 01 and 11 (step 3).
2. Set `GEMINI_API_KEY` / `GEMINI_MODEL` only if you want live classification;
   leave `MOCK_MODE` unset (defaults to mock) otherwise.
3. **Activate workflow 01 only.** 02–13 are invoked by Execute Workflow and
   must exist but stay inactive.

Check the bot is registered:

```bash
curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
```

`url` should be `https://<your-n8n>/webhook/<id>` and `last_error_message`
should be absent. A `409 Conflict` means another process is polling the same
token (or a second n8n instance holds the webhook).

## 5. Share the deep links

Replace `<bot>` with the bot username:

```
https://t.me/<bot>?start=kirana
https://t.me/<bot>?start=stationery
https://t.me/<bot>?start=clothing
https://t.me/<bot>?start=gym
```

Details:

- `/start` with no slug, an unknown slug, or a non-text message → the bot asks
  the customer to choose a business. It never defaults to kirana.
- A bare word (`kirana`, `grocery`, `dukaan`, `stationery`, `clothing`, `gym`) is
  also accepted as a selection.
- The selection is remembered per chat; `/start clothing` later switches it.

## 6. Test checklist (12 cases)

Run against the real bot, one fresh chat per line unless noted.

| # | Send | Expected |
|---|---|---|
| 1 | `/start` | Welcome + list of the four businesses; no kirana default |
| 2 | `/start kirana` | "Welcome to Demo Kirana Store" |
| 3 | `I want 2 kg rice and 1 soap` | Order summary with prices, asks Yes/No |
| 4 | `what is the price of atta` | Price answer, no order created |
| 5 | (after 3) `Yes` | "Your order has been confirmed" + order ID + **Simulated demo order** line |
| 6 | (after 3, new order) `No` | Cancellation reply; next message is treated as a new request |
| 7 | `/start clothing` then `2 kurtis` | Asks for missing size (and colour) |
| 8 | `2 kurtis size M in blue` | Complete clothing order summary, asks Yes/No |
| 9 | `/start stationery` then `3 notebooks` | Stationery order summary with prices |
| 10 | `/start gym` then `membership plans` | Monthly / quarterly / half-yearly / annual plans |
| 11 | `asdkjh` (nonsense) | Doesn't crash; asks to rephrase or hand off |
| 12 | Re-deliver the same update (Telegram retry, or toggle the workflow) | Duplicate `update_id` is ignored, no double reply |

Non-text input (photo/sticker) should get "I can only read text messages right
now." — that is the expected behaviour, not a failure.

## Known limitations

- **Orders and gym leads are simulated.** Replies say so. There is no backend
  order or lead endpoint yet (`backend/src/index.ts` is a stub).
- **Gemini is mocked by default.** Without `GEMINI_API_KEY` (and
  `MOCK_MODE=false`) the deterministic classifier is used and the output is
  marked as mock.
- **State store is a single n8n static-data blob.** Two updates for the same
  chat in the same instant can overwrite each other. Replace with Firestore via
  the backend conversation endpoint when it exists.
- **Retry in workflow 12 records a decision**; it does not re-execute the failed
  branch automatically.
- **No phone number is requested.** `customerPhone` stays null unless a future
  flow asks for it.
- **Clothing captures size and colour only.** The four-measurement schema is
  still unresolved in the product docs, so it is not invented here.

## Automated checks

```bash
cd integrations/n8n
npm run validate   # workflow structure + Execute Workflow references
npm test           # runs the real node jsCode in a VM; no Telegram calls
```

Neither command reads a bot token or sends a message. The old Python workflow
generators (`generate_workflows*.py`) are disabled on purpose — hand-editing
the JSON is the source of truth now.
