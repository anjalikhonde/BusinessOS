# BusinessOS — Engineering Documentation

**Product:** BusinessOS — One Platform. Every Business.  
**Initial workspaces:** DukaanOS, StationeryOS, ClothingOS, GymOS  
**Status:** Hackathon MVP documentation / implementation baseline  
**Design reference:** https://businessos-2.ai.studio/

## What is in this pack

| File | Purpose |
|---|---|
| `architecture.md` | System boundaries, components, deployment topology and security |
| `decisions.md` | Architecture decisions, assumptions and items to verify |
| `dataflow.md` | Main data flows, especially WhatsApp ordering |
| `design.md` | UI design source of truth and frontend implementation rules |
| `data-model.md` | Shared and workspace-specific Firestore data model |
| `api-contract.md` | Minimal backend API and webhook contracts |
| `whatsapp-integration.md` | WhatsApp + Gemini + n8n workflow and operational safeguards (channel layer superseded by Telegram) |
| `deployment.md` | Cloud Run deployment checklist and environment configuration |
| `team-ownership.md` | Team responsibilities and handoff boundaries |

**Channel update:** the n8n workflows now run on Telegram, not WhatsApp. See
[`integrations/n8n/docs/telegram-setup.md`](integrations/n8n/docs/telegram-setup.md)
for setup and the test checklist. The rest of this pack still describes the
original WhatsApp baseline.

## Current baseline vs confirmed implementation

The registration description proposes React, TypeScript, Tailwind CSS, Firebase, Gemini API, n8n, Meta WhatsApp Business Cloud API and Google Cloud Run. These documents use that proposal as the baseline. Backend framework, exact Firebase products, n8n hosting, API paths, authentication configuration and production credentials must be confirmed in the code and cloud project before release.

## MVP scope

- A single BusinessOS entry point and business-type selection.
- Four specialised workspaces sharing common platform services.
- Shared customer, product/catalogue, order, billing/payment and analytics foundations where applicable.
- Gym-specific memberships, attendance and renewals.
- WhatsApp customer journeys orchestrated by n8n, with Gemini used for language understanding and response drafting.
- Cloud Run public deployment, with Firebase used for authentication and data.

## Suggested implementation order

1. Confirm the actual repository structure and Firebase project.
2. Make the four workspaces render from a common shell and business-type configuration.
3. Implement one end-to-end vertical slice: kirana WhatsApp enquiry → verified catalogue/stock → order draft → customer confirmation → saved order.
4. Add the other three workspace workflows using the same shared contracts.
5. Deploy to Cloud Run and test the public URL, WhatsApp webhook and secrets.
6. Add invoice extraction and business insights only after core transactions are reliable.

## Non-goals for the hackathon MVP

Do not attempt a full ERP, complex accounting, multi-warehouse logistics, payment-gateway settlement, a generic workflow builder or all twelve future business categories. Keep the demo path reliable and observable.
