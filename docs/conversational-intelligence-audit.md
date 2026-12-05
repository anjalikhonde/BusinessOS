# BusinessOS — Conversational Intelligence Audit

**Scope:** the Telegram assistant built on n8n + Gemini across DukaanOS (kirana), StationeryOS, ClothingOS and GymOS.
**Date:** 2026-12-05
**Branch:** `main` (HEAD `8fdf089`)
**Live services:** Gemini verified live; n8n and Telegram still not reachable — see “Verification status”.
**Nothing was pushed.**

---

## 1. Executive summary

The reported failure was:

```
/start → gym → welcome → "prices" → "Please choose the business."
```

The assistant was behaving like a menu-driven chatbot, not a conversation. The
selection, the saved conversation and the reply router were three separate
stores with no shared recovery path, and the intent classifier was asked to
classify each message in isolation. A short follow-up such as `prices` carried
no business information of its own, so whenever the selection lookup missed,
the only safe-looking fallback was to show the global business menu again.

The fix is architectural, not cosmetic:

- the persisted conversation can now restore the business when the per-chat
  selection is missing;
- one central understanding step receives the active business, the saved
  entities/cart, the missing slots, the recent history and the original message;
- every message is merged into the persisted state instead of replacing it;
- the router selects a module from the persisted business, never from the words
  in the latest message;
- a non-idle conversation always continues in its owning module;
- each module has business-specific language and slot logic.

The reported symptom is now covered by an end-to-end test and no longer occurs:
the same sequence returns GymOS membership plans. It is explained by the
pre-existing separation of the three stores and by the context-blind classifier,
both of which are now addressed. Gemini was verified live on 2026-12-05 with the
configured key and `gemini-3.5-flash-lite`; n8n import and Telegram delivery were
**not** verified in this session.

---

## 2. What was actually happening

### 2.1 Three sources of truth

Before the change, three pieces of information lived in different places:

| Information | Where it lived | Failure |
|---|---|---|
| Selected business | per-chat static data (`chats[chatId].selectedSlug`) | lost after a restart/import or an execution that did not persist |
| Conversation draft | per-conversation record, keyed by business + chat | not consulted when the selection was missing |
| Reply routing | classifier output + router | had no way to recover the business from the draft |

A message like `prices` has no business word in it. If the chat selection was
empty, the resolver returned `business = null` and the only defined branch was
the selection menu. The conversation record still existed and still said
`businessType: "gym"`, but nothing read it. That is exactly the reported
“Please choose the business” loop.

### 2.2 A context-blind classifier

The classifier was given the message but not the conversation. Consequences:

- `prices` was classified as a generic price enquiry with no idea whether it
  meant grocery prices or membership prices;
- `2` after a product clarification was “just a number”;
- `yes` after a summary could be treated as a fresh order request;
- `in blue` / `medium` / `make rice 5 kg` could create a second line item or be
  dropped instead of updating the existing one;
- a model response could replace the customer's original text, so modules and
  history lost the real message.

### 2.3 Menu fallback instead of a business-specific answer

The global menu was the fallback for every “I don't know” path. A customer who
had already chosen GymOS should never see the four-business menu again; the
correct fallback is a GymOS sentence about memberships, plans, timings, trials
or personal training.

### 2.4 Slot filling was not real

The modules could produce a summary, but the “ask for the missing detail” path
was incomplete:

- an active draft did not reliably continue on a short follow-up;
- a numbered reply to an ambiguous product did not always resume the right item;
- clothing custom tailoring had no complete measurement model;
- gym had plan/name/phone fragments but no single slot-filling path.

### 2.5 Business-specific leakage

- Gym could receive cart/order language.
- Ready-made clothing could be asked for body measurements.
- Custom clothing could be asked for measurements without a stable field list.
- A same-business check-in (`gym` while already in GymOS) could wipe an active
  draft.

---

## 3. Evidence and reproduction attempt

The repository already had a VM harness that executes the real `jsCode` from the
workflow JSON with mocked n8n globals (`$json`, `$env`, `$()`,
`$getWorkflowStaticData`). It was extended with a multi-turn conversation
harness in `integrations/n8n/tests/conversation-intelligence.test.mjs` that runs
the same order as production:

```
inbound → normalizer → dedupe → identity → business resolver
→ conversation state → Gemini prompt → mock/live call → validate/merge
→ router → module / confirmation → Telegram sender capture → state store
```

The reported sequence (`/start gym` → `prices`) is now executed end to end. It
returns GymOS membership plan text and keeps `businessType: "gym"` in the
persisted conversation. The same test also proves that the menu string
`Please choose the business` is absent.

The live Gemini path was also exercised directly on 2026-12-05. The actual
`Build Gemini Prompt`, `Prepare Gemini Call`, `Extract Gemini Text`,
`Parse & Validate Gemini Response` and module nodes were run in the VM with a real
`generateContent` HTTP call. `gym → prices` returned membership plans; a full
`monthly plan → my name is Ravi → yes` sequence produced a simulated lead with a
`LEAD-...` ID. The live model sometimes returned an empty `entities` object, so
the validator now backfills missing slots from the deterministic result (live
values always win).

Because the exact failure depended on a lost/mismatched selection, the harness
also covers the recovery path: a conversation record with a business type can
restore the selection when the per-chat selection is missing.

---

## 4. Gap analysis

| Requirement | Before | After |
|---|---|---|
| Preserve business after `/start` | selection and draft separate; menu fallback | selection, draft and recovery path; menu only when genuinely unselected |
| Short follow-ups (`prices`, `2`, `yes`, `in blue`) | context-blind | persisted state passed into central NLU and router |
| Never invent prices/stock | partly enforced in modules | model output validated; prices always come from catalogue/plan data |
| Corrections (`make rice 5 kg`) | could add a second line | cart operations merged by product, one line updated |
| Business switching | could mix drafts | explicit switch starts a new conversation key; same-business check-in keeps the draft |
| Contextual yes/no | could be misread | confirmation handler only acts when a draft is really awaiting confirmation |
| Grocery cart | single-shot | add / set quantity / remove / set attribute, resolved each turn |
| Stationery order | single-shot | multi-item basket, ambiguity resume by number |
| Clothing variants | size/colour only | size/colour; custom tailoring asks four measurements one at a time |
| Gym | generic order language | membership/fitness language only: plans, prices, trial, personal training, lead |
| Hindi / Marathi / Hinglish | not consistently preserved | language detected and used in gym replies; original text preserved |
| Duplicate Telegram updates | dedupe present | dedupe retained and tested |
| Malformed model output | fallback existed | explicit fallback to deterministic result, or safe `unknown` when no fallback exists |

---

## 5. Business-specific findings

### DukaanOS (workflow 06, `module-dukaan.js`)
- The cart is rebuilt from `extractedItems` every turn, so add/remove/quantity
  changes survive as long as the state merge is correct.
- Ambiguity (`rice` has four matches) must keep `pendingAmbiguity` in state so a
  bare `2` resumes the correct product.
- A cart operation must not also be merged as a new line item; otherwise
  “make toor dal 5 kg” creates a duplicate.

### StationeryOS (workflow 07, `module-stationery.js`)
- Same contract as DukaanOS, but the catalogue has many similar notebook/pen
  matches, so numbered clarification is common and must be reliable.
- Units default to `piece` when the customer does not state one.

### ClothingOS (workflow 08, `module-clothing.js`, `clothing-clarify.js`)
- Ready-made items need `size` and `colour`; they must never be asked for body
  measurements.
- Custom tailoring needs `chestBust`, `waist`, `hips`, `shoulder` in that order.
  The catalogue (`Data/clothing-products.json`) has no per-product measurement
  fields, so measurements are stored on the order item, not invented as product
  data.
- Measurement phrases must not be parsed as item quantities (`chest 38` is not
  “38 kurtis”).

### GymOS (workflow 09, `gym-enquiry.js`)
- Prices must match `Data/gym-plans.json`: Daily ₹150, Monthly ₹1,200,
  Quarterly ₹3,000, Half-Yearly ₹5,400, Annual ₹9,000.
- Flow: plan → name → optional start date/timing → confirmation → simulated
  lead. Trial and personal-training interest are noted; trainer availability and
  charges are explicitly deferred to the team.
- Gym must not use cart/grocery/order words.

---

## 6. Verification status

**Verified live (2026-12-05):**

- The configured Gemini key authenticated against
  `generativelanguage.googleapis.com`.
- `gemini-3.5-flash-lite` returned valid JSON for the understanding prompt.
- The reported `gym → prices` sequence, run through the real workflow Code nodes
  plus the live API, returned GymOS membership plans and never the business menu.
- Live checks also covered Hindi, gym name capture, a kirana quantity correction,
  a custom-clothing request, and trial/personal-trainer interest.
- A full live `monthly plan → my name is Ravi → yes` flow produced a simulated
  lead (`LEAD-...`).

**Not verified:**

- n8n was not running, so the workflows were not imported or executed by an n8n
  instance. The Code nodes were executed directly in a Node VM with n8n globals
  mocked.
- Telegram delivery was not tested. The webhook 403 reported in
  `docs/telegram-live-test-report.md` is an n8n instance property and was not
  re-tested.
- n8n loads `integrations/n8n/.env` only when it starts from that directory (or
  when the same variables are exported in the environment). Starting n8n from the
  repository root will not read that file by default.

Therefore: the conversation logic and the live Gemini call are tested; n8n import
and Telegram delivery still need an owner-side run.

---

## 7. Conclusion

The root cause was not a missing prompt sentence. It was the lack of a single
authoritative conversation context and a router that trusted the latest message
more than the saved state. The fix centralises understanding, makes state
authoritative, and gives each business its own continuation rules. The reported
GymOS sequence is now covered by an end-to-end multi-turn test, the live Gemini
path was verified directly, and the full suite (44 tests) plus structural
validation (13 workflows, 108 nodes) passes.
