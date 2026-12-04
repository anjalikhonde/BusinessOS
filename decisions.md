# BusinessOS — Architecture Decisions

This log separates decisions already present in the project brief from implementation recommendations that the team should confirm.

## ADR-001 — One platform with specialised workspaces

**Status:** Accepted (product direction)  
**Decision:** BusinessOS is the parent platform; DukaanOS, StationeryOS, ClothingOS and GymOS are specialised workspaces.  
**Reason:** Shared platform capabilities can be reused while workflows remain tailored to each business type.  
**Consequence:** Use one business profile with a `businessType`; render workspace-specific modules from configuration and domain boundaries.

## ADR-002 — Modular monolith for the MVP

**Status:** Recommended; confirm against repository  
**Decision:** Keep one backend application with clearly separated modules rather than four microservices.  
**Reason:** A small team and short hackathon timeline benefit from simpler deployment, debugging and local development.  
**Consequence:** Maintain module boundaries in code; extract services only when scale or independent ownership justifies it.

## ADR-003 — React, TypeScript and Tailwind CSS

**Status:** Proposed in registration brief  
**Decision:** Use React + TypeScript + Tailwind CSS for the web UI.  
**Reason:** Matches the stated project stack and supports reusable components.  
**Consequence:** Share types and validation schemas where practical; do not duplicate business rules in UI components.

## ADR-004 — Firebase for identity and persistence

**Status:** Proposed in registration brief; product configuration to verify  
**Decision:** Use Firebase Authentication and Cloud Firestore as the initial identity/data layer.  
**Reason:** Managed services reduce infrastructure overhead.  
**Consequence:** Tenant access must be enforced with Firestore rules and backend authorization. Confirm whether the frontend uses Firestore directly or exclusively through the API. Critical writes should be server-side.

## ADR-005 — Cloud Run as application runtime

**Status:** Proposed in registration brief  
**Decision:** Deploy the backend (and optionally built frontend assets) to Google Cloud Run.  
**Reason:** Managed container runtime with a public HTTPS endpoint suitable for APIs and webhooks.  
**Consequence:** The app must listen on the port supplied by the Cloud Run environment, be stateless between requests and externalize persistent state.

## ADR-006 — Gemini is an assistant, not the system of record

**Status:** Accepted design principle  
**Decision:** Gemini interprets language, extracts fields and generates explanations; Firestore/business APIs remain authoritative.  
**Reason:** AI output can be uncertain and must not independently determine stock, price, payment or order success.  
**Consequence:** Use structured output, server-side validation, confirmation steps and API-backed facts.

## ADR-007 — n8n orchestrates WhatsApp workflows

**Status:** Proposed in registration brief  
**Decision:** Use n8n to coordinate inbound WhatsApp messages, Gemini interpretation, BusinessOS API calls and outbound replies.  
**Reason:** Workflow orchestration can be changed without embedding every conversation step in the frontend.  
**Consequence:** Define explicit workflow states, retries, idempotency and manual fallback. Confirm where n8n is hosted.

## ADR-008 — Meta WhatsApp Business Cloud API

**Status:** Proposed in registration brief  
**Decision:** Use the official WhatsApp Business Cloud API for customer messaging.  
**Reason:** Official API supports business messaging and webhooks.  
**Consequence:** Complete Meta app/business setup, webhook verification, approved templates where required, and policy-compliant customer opt-in.

## ADR-009 — Tenant-scoped data

**Status:** Required architecture constraint  
**Decision:** All business-owned records are scoped by `businessId`.  
**Reason:** Multiple businesses share the platform and must not see each other's records.  
**Consequence:** Derive tenant access from authenticated membership, not user-supplied IDs alone. Add cross-tenant authorization tests.

## ADR-010 — Confirm before committing customer orders

**Status:** Recommended MVP behavior  
**Decision:** WhatsApp ordering follows draft → summary → customer confirmation → committed order.  
**Reason:** Natural-language interpretation can be ambiguous; confirmation prevents accidental orders.  
**Consequence:** A Gemini response saying “order placed” is prohibited until the backend confirms successful persistence.

## Open decisions to verify before release

- Exact backend framework and repository structure.
- Whether frontend reads Firestore directly or all reads/writes pass through the API.
- Firebase project, Authentication providers, Firestore region and rules.
- n8n hosting location, credentials and public webhook URL.
- WhatsApp Cloud API phone number ID, business account, app and webhook setup.
- Gemini model name, API access method, quotas and secret storage.
- Cloud Run service name, region, service account and public/private endpoint policy.
- Whether demo data is seeded and how it is separated from real customer data.
