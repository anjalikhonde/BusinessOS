# BusinessOS — Data Flows

## 1. Owner onboarding and workspace selection

```mermaid
sequenceDiagram
    actor Owner
    participant UI as React UI
    participant Auth as Firebase Auth
    participant API as BusinessOS API
    participant DB as Firestore
    Owner->>UI: Sign up / sign in
    UI->>Auth: Authenticate
    Auth-->>UI: Firebase ID token
    Owner->>UI: Create business and choose type
    UI->>API: POST /api/businesses (ID token)
    API->>Auth: Verify token
    API->>DB: Create business + owner membership
    DB-->>API: Saved business
    API-->>UI: businessId + businessType
    UI-->>Owner: Open specialised workspace
```

## 2. WhatsApp order flow (reference flow)

```mermaid
sequenceDiagram
    actor Customer
    participant WA as WhatsApp
    participant N8N as n8n
    participant GEM as Gemini
    participant API as BusinessOS API
    participant DB as Firestore
    Customer->>WA: "Need 2 kg rice and 1 oil"
    WA->>N8N: Inbound webhook event
    N8N->>N8N: Deduplicate provider event
    N8N->>GEM: Extract intent/items (structured output)
    GEM-->>N8N: Candidate item names + quantities
    N8N->>API: Resolve catalogue and current prices
    API->>DB: Read tenant catalogue/stock
    DB-->>API: Verified items and availability
    API-->>N8N: Matched items, prices, stock
    N8N->>WA: Send order summary and ask confirmation
    Customer->>WA: Confirm
    WA->>N8N: Confirmation event
    N8N->>API: Create order with idempotency key
    API->>DB: Validate stock and persist order
    DB-->>API: Committed order ID
    API-->>N8N: Order confirmation result
    N8N->>WA: Send confirmed order ID/status
```

**Critical rule:** Before confirmation, the flow creates only a draft/quote. The committed order is created by the BusinessOS API after customer confirmation. The backend rechecks price and stock at commit time.

## 3. Clothing order flow

1. Customer sends a product request and required size/colour.
2. Gemini extracts product, size, colour and quantity as candidate fields.
3. BusinessOS resolves the exact product variant and variant-level stock.
4. If size or colour is missing/ambiguous, ask a follow-up question.
5. Show a summary including variant, quantity, price and fulfilment choice.
6. Commit only after customer confirmation and a final stock check.

Use a controlled size vocabulary only if the merchant has configured it. Never assume every clothing store uses the same sizing system.

## 4. Stationery order flow

1. Extract product names, editions/specifications where applicable, and quantities.
2. Resolve each item against the business catalogue.
3. Support bulk quantity and optional school/class list as a later enhancement.
4. Return unavailable or unmatched items for clarification.
5. Confirm summary and create order through the backend.

## 5. Gym membership enquiry flow

1. Customer asks about plans, fees, facilities or availability.
2. Gemini identifies enquiry intent and any preferred plan/duration.
3. Backend returns current configured plans, fees and availability information.
4. Bot explains verified options and collects required contact details with consent.
5. Create a membership lead or pending enrolment; do not mark paid/active until the backend receives a verified payment/owner action.
6. Send renewal reminders only where consent and messaging rules permit.

## 6. Invoice extraction flow

1. Owner uploads supplier invoice image/PDF through authenticated UI.
2. Backend checks file type/size and stores it in approved storage (storage product must be confirmed).
3. Backend sends the file to Gemini for structured extraction.
4. Backend validates extracted fields and maps products to catalogue candidates.
5. Owner reviews and edits the proposed purchase entry.
6. Only owner confirmation creates purchase/stock records.

AI extraction is a draft, not an automatic stock update.

## 7. AI business assistant flow

1. Owner asks a question in the dashboard.
2. Backend authenticates the owner and determines business scope.
3. Backend fetches the relevant facts from Firestore using authorized queries.
4. Gemini receives only the minimum necessary context and produces an answer.
5. UI displays the answer with supporting figures/time period where available.

Never let Gemini issue unrestricted database queries or invent business metrics.

## 8. Failure paths

- Duplicate webhook: acknowledge/ignore after idempotency check.
- Unmatched product: ask the customer to clarify; do not create an invalid line item.
- Insufficient stock: offer available quantity or ask owner/customer for next step.
- Gemini timeout/invalid JSON: retry once if safe, then use a deterministic fallback or hand off.
- API/Firestore failure: do not claim success; return a retryable message.
- WhatsApp send failure: record delivery failure and retry within policy limits.
- Payment ambiguity: leave payment pending; do not mark paid based on a chat message or screenshot alone.
