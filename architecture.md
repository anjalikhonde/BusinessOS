# BusinessOS — System Architecture

## 1. Architecture summary

BusinessOS is a **multi-tenant modular monolith** for the MVP. It has one shared platform and four business-specific workspaces:

- BusinessOS: onboarding, business profile and workspace selection.
- DukaanOS: kirana/grocery catalogue, stock, orders and billing.
- StationeryOS: stationery/books catalogue, stock, bulk orders and billing.
- ClothingOS: apparel catalogue, size/colour variants, stock and orders.
- GymOS: plans, memberships, attendance, payment status and renewals.

A modular monolith keeps the hackathon deployment simple while preserving clear module boundaries. Do not create four independently deployed applications for the MVP.

## 2. Logical architecture

```mermaid
flowchart TB
    C[Business owner / staff] --> UI[React + TypeScript + Tailwind UI]
    W[Customer on WhatsApp] --> META[Meta WhatsApp Cloud API]
    UI --> AUTH[Firebase Authentication]
    UI --> API[BusinessOS API on Cloud Run]
    AUTH --> API
    API --> FS[(Cloud Firestore)]
    API --> GEM[Google Gemini API]
    META --> N8N[n8n workflow orchestration]
    N8N --> GEM
    N8N --> API
    API --> META
    API --> FS
    API --> LOG[Cloud Logging]
    N8N --> LOG
```

The diagram is logical, not a claim that every connection has already been implemented. The exact webhook direction and whether n8n or Cloud Run sends outbound WhatsApp messages must be fixed in the deployed workflow.

## 3. Technology choices

| Layer | Baseline |
|---|---|
| UI | React, TypeScript, Tailwind CSS |
| UI design/prototyping | Google AI Studio; visual reference at the supplied BusinessOS URL |
| Assembly / coding workspace | Google Antigravity |
| API | Node.js + TypeScript API on Cloud Run (recommended implementation choice; verify repository) |
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
| AI | Google Gemini API, called server-side |
| Workflow automation | n8n |
| Customer messaging | Meta WhatsApp Business Cloud API |
| Runtime | Google Cloud Run |
| Logs | Google Cloud Logging |

The registration document names “business APIs and transaction logic” but does not specify an API framework. Node.js + TypeScript is a recommendation, not a confirmed existing implementation.

## 4. Runtime responsibilities

### Frontend
- Render the shared BusinessOS shell and the selected workspace.
- Collect input and display business data.
- Call authenticated backend APIs for sensitive or transactional operations.
- Never hold Gemini, Meta, Firebase Admin or other privileged server credentials.
- Do not calculate authoritative prices, stock or membership payment status in the browser.

### Cloud Run API
- Verify Firebase ID tokens.
- Resolve the user's permitted business and role.
- Enforce tenant boundaries and business-specific validation.
- Own order creation, stock changes, billing records and membership state transitions.
- Read/write Firestore.
- Call Gemini for bounded AI tasks; validate its output before using it.
- Expose WhatsApp webhook endpoints if the chosen integration design routes webhooks through the API.
- Return stable, documented JSON responses.

### Firestore
- Store tenant-scoped business records.
- Use server-side writes for critical transactions.
- Use Firestore Security Rules to prevent cross-tenant access from clients.
- Add indexes for known query patterns.

### n8n
- Receive WhatsApp events and orchestrate conversation steps.
- Call Gemini to interpret customer intent where appropriate.
- Call BusinessOS APIs to retrieve verified catalogue data and create/update orders.
- Send WhatsApp replies through Meta Cloud API.
- Keep workflow state and retry behavior explicit. Do not treat an LLM response as proof that an order was saved.

### Gemini
- Interpret natural language and extract structured intent.
- Summarise or draft responses using data returned by BusinessOS.
- Suggest insights from verified records.
- Must not invent prices, stock, order IDs, payment status or membership availability.

## 5. Multi-tenant model

Every business-owned record must carry `businessId`. A user may belong to one or more businesses through a membership/role mapping.

The backend must derive the allowed `businessId` from the authenticated identity and membership record. Do not trust a client-supplied `businessId` without checking access.

Suggested roles:
- `owner`: full access to one business.
- `manager`: operational access, limited settings.
- `staff`: scoped operational access.
- `viewer`: read-only access.

## 6. Workspace modularity

Use a shared shell and shared domain services. Workspace-specific UI and validation should be selected using a stable `businessType` value:

- `kirana`
- `stationery`
- `clothing`
- `gym`

Shared modules: business profile, staff, customers, notifications, audit events and basic reporting.

Specialised modules:
- Kirana: products, units, stock, purchase entries, customer orders.
- Stationery: products, categories, stock, bulk orders.
- Clothing: products, variants (size/colour), variant-level stock and orders.
- Gym: membership plans, member records, attendance, renewals and payment tracking.

Do not force gym memberships into a product-inventory model. Reuse customer and payment concepts, but keep domain entities distinct.

## 7. Deployment topology

Recommended MVP topology:
- One Cloud Run service for the BusinessOS API and, if convenient, the built React static assets.
- Firebase Authentication and Cloud Firestore as managed services.
- n8n hosted as a separately managed service or existing deployment; do not assume it is part of Cloud Run.
- Meta WhatsApp Cloud API and Gemini accessed over HTTPS from trusted server-side components.

If frontend and API are deployed separately, configure explicit CORS origins and keep the same API contracts.

## 8. Security requirements

1. Store secrets in Secret Manager or the Cloud Run secret integration, never in source control or frontend environment variables.
2. Verify Firebase ID tokens on every protected API request.
3. Enforce business membership and role checks server-side.
4. Validate all input with schemas; validate Gemini JSON output too.
5. Verify Meta webhook subscription challenge and request signatures according to Meta's current documentation.
6. Make webhook processing idempotent using the provider message/event ID.
7. Apply rate limits and request size limits to public endpoints.
8. Avoid logging access tokens, full customer messages or unnecessary personal data.
9. Use least-privilege service accounts.
10. Keep Firestore client rules restrictive; privileged server access must still enforce authorization in application code.

## 9. Reliability and observability

- Include a request/correlation ID in API and workflow logs.
- Record order state transitions and webhook processing outcomes.
- Retry transient provider failures with bounded exponential backoff.
- Use idempotency keys for order creation and webhook processing.
- Provide a dead-letter/manual-review path for failed automation.
- Expose a lightweight `/health` endpoint for Cloud Run health checks.
- Track at minimum: API errors, webhook failures, Gemini errors, order creation failures and message delivery failures.
