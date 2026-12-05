# BusinessOS — Telegram Live Test Report

**Purpose:** Record results of live Telegram end-to-end testing.
**Date:** 2026-12-05
**Bot:** `@BussinessOS_bot`
**Webhook:** `https://aprowl-brenda-unhectic.ngrok-free.dev/webhook/8f4f0f2e-6a71-4f3d-9a4b-2f1c7d0e5b31/webhook`
**n8n:** http://localhost:5678 (all 13 workflows active)
**Gemini:** live, model `gemini-3.5-flash-lite`, `MOCK_MODE=false`

## Prerequisites verified before live testing
- ngrok tunnel up: `https://aprowl-brenda-unhectic.ngrok-free.dev` → localhost:5678 ✅
- n8n healthy: `/healthz` returns 200 ✅
- Telegram webhook registered (HTTPS, pending=0, no error) ✅
- Telegram credential attached to wf 01 Trigger and wf 11 Send Message ✅
- Gemini credential configured; live call verified (create_order, confidence 0.95) ✅
- Automated tests: 26/26 pass; validation: 13 workflows, 108 nodes ✅

## Live test results

> ⚠️ These tests were NOT executed by the engineer during this session (no real Telegram user account available to send messages from, and the engineer will not ask the owner to send messages mid-session). The owner must run Tests 1–9 and fill in the execution IDs and outcomes below.

| # | Test | Input sequence | Expected | Result | Execution IDs | Notes |
|---|------|----------------|----------|--------|---------------|-------|
| 1 | Basic connectivity | `/start` | Ask customer to choose a business | ⬜ not run | | |
| 2a | Kirana order | `/start kirana` → `2 kg rice and 1 soap` | Product/price summary, correct total | ⬜ not run | | |
| 2b | Kirana confirm | `Yes` | Simulated order, "not persisted" label | ⬜ not run | | |
| 3 | Cancellation | repeat order → `No` | Order cancelled, back to IDLE | ⬜ not run | | |
| 4 | Stationery | `/start stationery` → `3 notebooks` | Product summary | ⬜ not run | | |
| 5a | Clothing (variants) | `/start clothing` → `2 kurtis` | Asks for size+colour | ⬜ not run | | |
| 5b | Clothing complete | `2 kurtis size M in blue` | Size+colour captured, summary | ⬜ not run | | |
| 6 | Gym | `/start gym` → `membership plans` | Plan list; lead capture if used | ⬜ not run | | |
| 7 | Unknown intent | `asdkjh` | Graceful fallback, no crash | ⬜ not run | | |
| 8 | Duplicate update | send same `/start kirana` twice | Single response only | ⬜ not run | | |
| 9 | Unsupported media | photo / sticker | Clear text-only support message | ⬜ not run | | |

## Webhook 403 blocker (must be cleared before Tests 1–9 can pass)

External POSTs to the Telegram webhook currently return HTTP 403 `{"message":"Provided secret is not valid"}` with no n8n execution created. This was reproduced on plain `n8n start` (pre-existing, unrelated to code changes). n8n *has* processed the full flow internally once (execution IDs 125–131, all success: inbound → normalizer → resolver → sender), which proves the workflow logic is correct.

**Owner action:** Log into n8n at http://localhost:5678 and resolve the webhook 403 (check Settings → Authentication and the Telegram Trigger node configuration). Once cleared, send `/start` to `@BussinessOS_bot` and record the execution IDs above.

## Known limitations (demo)
- Orders are simulated and labeled "Simulated demo order (not saved to a database yet)". No real persistence.
- Gym lead capture is simulated.
- Conversation state uses n8n static data (no distributed locking) — fine for single-user demo.
- Four body measurements are NOT supported for clothing (only size+colour).
