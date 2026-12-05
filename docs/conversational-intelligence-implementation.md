# BusinessOS — Conversational Intelligence Implementation Report

**Scope:** n8n + Gemini Telegram assistant for DukaanOS, StationeryOS, ClothingOS and GymOS.
**Date:** 2026-12-05
**Branch:** `main` (HEAD `8fdf089`)
**Status:** implementation complete; Gemini verified live; n8n import and Telegram delivery **not** verified.
**Nothing was pushed.**

This report is organised as the nine required points.

---

## 1. Summary of the change

The assistant was menu-driven: `/start` selected a business, but short follow-up
messages such as `prices` could lose that business and fall back to the global
“Please choose the business” menu. The change turns the assistant into a
stateful, slot-filling conversation.

The work is split between:

- **`integrations/n8n/engine/`** — readable JavaScript sources for every Code
  node that was replaced;
- **`integrations/n8n/sync-engine.mjs`** — deterministic mapping that injects
  each engine file into the matching workflow JSON `jsCode`;
- **`integrations/n8n/tests/`** — structural validation, a drift guard and two
  end-to-end test suites that execute the real `jsCode` in a Node VM.

The Telegram credentials, ngrok configuration, webhook IDs, workflow IDs and
node graph were left intact. Only Code-node logic (and the validator's
`customerPhone` allowance) changed.

---

## 2. Root cause addressed

The failure had three layers:

1. **State fragmentation.** The selected business, the saved draft and the
   router were separate stores. A missing per-chat selection had no recovery
   path, even when a conversation record still named the business.
2. **Context-blind understanding.** The classifier received one message at a
   time. `prices`, `2`, `yes`, `in blue` and `make rice 5 kg` had no reliable
   meaning without the draft.
3. **Menu as a universal fallback.** Any unresolved path sent the four-business
   menu, even to a customer who had already selected GymOS.

The design principle now is: **the persisted conversation is authoritative for
business identity, and the latest message is interpreted in that context.**

---

## 3. Architecture and data flow

```
Telegram update
  → 01 Normalize Telegram Update
  → 02 Normalize / validate / enrich
  → 13 dedupe (stateOp: dedupe)
  → 03 Resolve Telegram Chat Identity
  → 13 get_context        (selection + recovery + requested slug)
  → 03 Resolve Business & Customer
      ├─ explicit/initial selection → selection reply + state patch
      └─ existing conversation      → 13 get_conversation
  → 03 Apply Conversation State
  → 04 Build Gemini Prompt  (business + state + history + original text)
  → 04 Prepare Gemini Call  (live HTTP or deterministic mock)
  → 04 Parse & Validate Gemini Response (tolerant parse, merge, slots)
  → 05 Determine Route
      ├─ confirm/cancel while awaiting → 10 confirmation handler
      ├─ active non-idle conversation  → owning module
      ├─ module intent                 → 06 / 07 / 08 / 09
      └─ greeting/repeat/unknown       → 05 business-specific direct reply
  → 11 Prepare Telegram Response → Send Telegram Message
  → 11 Capture Telegram Response → 13 set_conversation (only after a send)
  → customer
```

Key properties:

- **A module is always chosen from the persisted `businessType`.** The router
  never guesses the business from the latest words.
- **A non-idle conversation continues in its owning module**, even when the
  model is unsure.
- **State is written only after a successful Telegram send.** A failed send
  does not advance the draft.
- **The legacy sender workflow id `whatsapp-response-sender` is preserved**
  because other workflows reference it.

---

## 4. Central structured NLU

### 4.1 Prompt (`engine/understanding-context.js`, workflow 04)

The prompt receives:

- active business ID, name and type;
- module-specific domain, units, example items, supported intents, required
  slots and guidance;
- the persisted conversation snapshot: state, stage, current intent, pending
  confirmation, entities, cart items, missing/provided information, last
  assistant response and lead data;
- the last 12 history turns;
- the customer's original message, byte-for-byte.

The model is explicitly told to **understand, not write the final reply**, and
to preserve language (`en|hi|hinglish|mr`).

### 4.2 Output contract

The model returns one JSON object with:

- `schemaVersion`, `businessType`, `intent`, `confidence`, `language`;
- `entities` (`customerName`, `customerPhone`, items, cart operations,
  membership fields, size, colour, measurements);
- `providedInformation`, `missingInformation`, `conversationStage`,
  `requiresConfirmation`, `responseStrategy`.

### 4.3 Live and mock modes (`engine/understanding-prepare.js`)

- `MOCK_MODE` defaults to on unless explicitly `false`.
- Without `GEMINI_API_KEY`, the deterministic mock runs.
- The mock is context-aware: it reads the persisted state so `prices`, `two`,
  `in blue`, `yes`, `add two more` and `make rice 5 kg` mean the same thing in
  mock mode as they should in live mode.
- The mock emits the same schema, so both paths go through the same validation
  and merge code.
- Local configuration lives in `integrations/n8n/.env` (gitignored). It sets
  `MOCK_MODE=false` and `GEMINI_MODEL=gemini-3.5-flash-lite`.
- **Live verification:** the real endpoint was called on 2026-12-05 with the
  configured key/model. The key authenticated, the model returned valid JSON,
  and the actual workflow Code nodes produced the expected module replies. The
  live checks are listed in section 9.

### 4.4 Validation and malformed output (`engine/understanding-validate.js`)

- Strips Markdown fences and extracts the first JSON object.
- If parsing fails, falls back to the deterministic `mockResult` when present.
- If neither is usable, returns a safe result: `intent: "unknown"`,
  `confidence: 0`, `missingInformation: ["parse_error"]`.
- Restores the customer's original text, because the previous node replaces
  `text` with the model response.
- Clamps confidence to `0..1` and rejects unknown intents.
- **A model cannot change the business silently.** A switch is accepted only
  when the intent is a switch and the model supplies a different valid type.
- Never accepts model-provided prices, stock, product IDs or availability;
  modules resolve those from embedded catalogues and plan data.
- **Deterministic backfill for live gaps.** The live model occasionally returned
  an empty `entities` object or omitted a slot the customer had clearly stated.
  Because `mockResult` is computed on every call, the validator now fills only
  missing fields from it (name, phone, plan, schedule, trial/trainer interest,
  items, cart operations, measurements, and a confident intent when the live
  model says `unknown`). Live values always win. The result records the filled
  fields in `deterministicBackfill` so the behaviour is visible and testable.

---

## 5. Conversation state and slot filling

### 5.1 State store (`engine/state-store.js`, workflow 13)

Single writer for:

- `chats[chatId]`: `selectedSlug`, recent update IDs, last conversation key;
- `conversations[conversationKey]`: identity, business, stage, intent,
  entities, items, measurements, missing/provided/inferred information,
  history, pending confirmation, last assistant response, lead data.

Operations: `get_context`, `resolve_selection`, `dedupe`, `get_conversation`,
`set_conversation`, `delete_conversation`.

`set_conversation` **merges** rather than replaces nested state, so a short
follow-up cannot erase an earlier item, measurement or name.

### 5.2 Slot filling

- Missing information is computed from the merged state after every message.
- Modules ask one genuinely missing detail at a time.
- Attribute-only replies (`medium`, `in blue`, `two`) apply to the pending item.
- A numbered reply resumes the pending ambiguity.

### 5.3 Corrections

Cart operations are explicit: `add_quantity`, `set_quantity`, `remove`,
`set_attribute`. `make toor dal 5 kg` updates the existing dal line instead of
creating a second one. Clothing size/colour/measurement corrections replace the
old value.

### 5.4 Contextual yes/no

`engine/confirmation.js` (workflow 10) acts only when the conversation is
actually awaiting confirmation. `Yes` re-enters the owning module exactly once;
`No` clears the draft and returns to `IDLE`. Gym’s “yes” produces a membership
lead, not a product order.

### 5.5 Duplicate updates

`dedupe` stores recent Telegram `update_id`s per chat (last 200) and rejects a
repeat before any state change.

---

## 6. Business switching and context recovery

- `/start <slug>`, a bare business word and `switch to <slug>` all resolve
  through `engine/resolver-identity.js`.
- An unknown slug is rejected; the system never defaults to kirana.
- `engine/resolver-business.js` resolves the business in priority order:
  1. explicit request;
  2. persisted per-chat selection;
  3. the business recorded in the last conversation for this chat.
- Switching business starts a new conversation key, so drafts do not leak.
- Repeating the same business or `/start` while a draft is active is treated as
  a check-in: it replies “You're currently chatting with …” and **does not**
  wipe the cart, order or lead (`skipStatePersistence`).
- A conversation whose selection was lost is recovered from its saved
  `businessType`, which removes the reported “GymOS customer sees the menu”
  failure mode.

---

## 7. Business-specific logic

### DukaanOS / kirana (workflow 06)
- Grocery cart: add, remove, set quantity, set attributes.
- Product/stock/price lookups from the embedded catalogue.
- Ambiguity (`rice` → four matches) asks for a number and resumes correctly.
- Simulated commit is labelled “Simulated demo order” and returns an `ORD-` ID.

### StationeryOS (workflow 07)
- Multi-item basket (`10 notebooks and 5 staplers`).
- Numbered ambiguity resolution.
- Stock and not-found clarification.
- Simulated commit with the same honest labelling.

### ClothingOS (workflow 08)
- Ready-made items require `size` + `colour` only.
- Custom/tailored items require four measurements in order:
  `chestBust` → `waist` → `hips` → `shoulder`.
- One missing measurement is asked at a time (`clothing-clarify.js`).
- Measurement units are preserved (default inches) and corrections are allowed.
- Measurement phrases are removed before quantity parsing, so `chest 38` is not
  read as 38 garments.
- The product catalogue has sizes/colours only; measurements are stored on the
  order item, never invented as catalogue data.

### GymOS (workflow 09)
- Membership language only: plans, prices, timings, trial, personal training.
- No cart/grocery/order language.
- Plans and prices match `Data/gym-plans.json`:
  Daily ₹150, Monthly ₹1,200, Quarterly ₹3,000, Half-Yearly ₹5,400, Annual ₹9,000.
- Flow: plan → name → optional start date/timing → confirmation → simulated lead.
- Trial and personal-training interest are recorded; trainer availability and
  charges are deferred to the team rather than invented.
- Hindi, Hinglish and Marathi replies are available for the plan list/welcome.

---

## 8. Language, tone and reliability

- **Original message preserved.** The NLU restores `originalMessage`/`text`
  before modules, confirmations and history use it.
- **Language detection** covers Devanagari (Hindi vs Marathi markers), Roman
  Hinglish and English. Gym replies use the detected language.
- **Personalization.** The customer name from state is used where available;
  replies refer to the active business instead of repeating the global menu.
- **No invented facts.** Prices, stock, product IDs, plan benefits and order
  IDs come from code/catalogue data. The model is explicitly forbidden from
  inventing them, and validation ignores such fields if returned.
- **Graceful fallback.** A malformed model response degrades to the
  deterministic result or to a safe `unknown` with a business-specific help
  sentence.
- **Live-gap backfill.** If a live response is structurally valid but omits a
  slot, the deterministic extractor fills only the missing field. The reply is
  still labelled `understandingSource: "live"`; `deterministicBackfill` records
  what was supplied.
- **State after send only.** The sender persists state only after Telegram
  confirms a `message_id`, so a failed send does not corrupt the draft.
- **Drift guard.** `tests/engine-sync.test.mjs` fails if a workflow `jsCode`
  differs from its `engine/` source. `npm run engine:sync` is the only supported
  way to update the embedded code.
- **Persistence caveat.** n8n workflow static data is a single JSON blob flushed
  at execution end. Two simultaneous updates for the same chat can race. This is
  acceptable for a single-user MVP; use Firestore/Redis/backend state before
  horizontal scaling.

---

## 9. Verification, files and deployment notes

### Commands run

```
cd integrations/n8n
npm run validate
npm test
```

### Results

- `npm run validate` → **Workflow validation passed: 13 workflows, 108 nodes.**
- `npm test` → **44 tests, 44 pass, 0 fail.**

The 44 tests are:

- 26 existing Telegram/workflow tests (`tests/telegram-flow.test.mjs`);
- 17 conversation tests (`tests/conversation-intelligence.test.mjs`), including
  four deterministic regression tests for live-gap backfill;
- 1 engine/workflow drift test (`tests/engine-sync.test.mjs`).

The multi-turn suite covers:

- `/start gym` → `prices` stays in GymOS and returns membership plans;
- gym plan → name → contextual `yes` → simulated lead;
- business switch isolates the previous draft;
- quantity correction updates one cart line;
- add/remove cart items;
- stationery ambiguity resolved by `2`;
- custom clothing collects all four measurements;
- ready-made clothing asks size/colour, not measurements;
- gym trial/personal-training language;
- Hindi gym prices keep the Hindi acknowledgement;
- bare business-word switching never re-shows the menu;
- same-business check-in does not wipe an awaiting confirmation;
- malformed model output falls back safely;
- a live gym response with empty `entities` is backfilled with the name and plan;
- a live clothing response with empty `entities` keeps the custom item and asks
  for the missing measurements;
- a live cart correction updates the existing line, and a missing operation is
  backfilled;
- a live `unknown` intent falls back to a confident deterministic intent.

### Live Gemini verification (2026-12-05)

`integrations/n8n/.env` was created from the supplied template (gitignored). The
pasted `GEMINI_API_KEY==...` had a doubled `=`; it was corrected to a single `=`
so the key parses. No secret is written to a tracked file or to this report.

Using the actual workflow Code nodes and a real `generateContent` request:

| Check | Result |
|---|---|
| Key + `gemini-3.5-flash-lite` | HTTP 200, valid JSON |
| `gym` → `prices` | `price_enquiry` → GymOS plan list, no business menu |
| Hindi `मेंबरशिप की कीमत क्या है?` | `language: hi`, `price_enquiry` |
| `my name is Ravi` while collecting | name backfilled as `Ravi`, plan preserved |
| `make toor dal 5 kg` | existing line updated to `5 kg` |
| `custom kurti size M in blue` | custom item kept, missing measurements requested |
| `trial session and personal trainer` | trial/trainer flags set, fitness language |
| `monthly plan` → `my name is Ravi` → `yes` | simulated lead with `LEAD-...` ID |

### Files changed or added

| Path | Change |
|---|---|
| `integrations/n8n/engine/*.js` | 19 readable Code-node sources (new) |
| `integrations/n8n/sync-engine.mjs` | engine → workflow `jsCode` sync (new) |
| `integrations/n8n/workflows/03,04,05,06,07,08,09,10,11,13-*.json` | embedded `jsCode` updated |
| `integrations/n8n/tests/conversation-intelligence.test.mjs` | multi-turn suite (new) |
| `integrations/n8n/tests/engine-sync.test.mjs` | drift guard (new) |
| `integrations/n8n/tests/validate.mjs` | allow optional `customerPhone` in `04-` NLU |
| `integrations/n8n/package.json` | add `engine:sync`; include new tests |
| `integrations/n8n/.env` | local config (gitignored; never committed) |
| `docs/conversational-intelligence-audit.md` | audit report (new) |
| `docs/conversational-intelligence-implementation.md` | this report (new) |

### Still not verified

- **n8n import/execution.** n8n was not running, so the workflows were not
  imported or executed by an n8n instance. The Code nodes were executed directly
  in a Node VM with n8n globals mocked.
- **Telegram delivery.** The previously reported webhook 403
  (`Provided secret is not valid`) was not re-tested; it is an n8n instance
  issue, not a conversation-logic issue.
- **Environment loading.** n8n loads `integrations/n8n/.env` only when it starts
  from that directory (or when the same variables are exported in the shell).
  Starting n8n from the repository root will not read that file by default.

### Deployment steps for the owner

1. Start n8n from `integrations/n8n` so `.env` is loaded, or export
   `GEMINI_API_KEY`, `GEMINI_MODEL` and `MOCK_MODE=false` in the n8n process.
2. Import the workflows from `integrations/n8n/workflows/`.
3. Confirm the Telegram credential and ngrok webhook are still attached.
4. Send a real sequence: `/start gym` → `prices` → `monthly plan` → a name →
   `yes`.
5. Confirm the reply is GymOS membership text, the lead is simulated, and no
   global menu appears.
6. Repeat once for kirana (`2 kg toor dal` → `make it 5 kg` → `yes`) and once
   for clothing (`one kurti` → size → colour).

**No push to GitHub was performed.**
