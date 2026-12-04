# BusinessOS — n8n Environment Discovery Report

**Date:** 2026-12-04  
**Inspected by:** Yash (WhatsApp Automation & Deployment)  
**Project:** BusinessOS — One Platform. Every Business.

---

## Component Status Summary

| Component | Status | Details |
|---|---|---|
| **n8n** | **INSTALLING** | n8n v2.35.7 installing via npm (background process). Binary not yet on PATH. Global install at `C:\Users\Yash\AppData\Roaming\npm\node_modules\n8n\`. Version will be confirmed once install completes. |
| **Gemini API** | **PENDING** | No credential configured in n8n yet. API key needed from Google AI Studio. |
| **Meta Developer** | **BLOCKED** | Yash is currently setting up Meta Developer account. No WhatsApp Business Account, phone number, or access token available yet. |
| **WhatsApp Cloud API** | **BLOCKED** | Depends on Meta Developer setup. Phone Number ID, Access Token, Business Account ID, App Secret, Verify Token all pending. |
| **BusinessOS Backend** | **NOT DEPLOYED** | API contract defined in `api-contract.md` but no Cloud Run deployment exists yet. Anjali is building the backend. |
| **Firestore** | **NOT CONFIGURED** | Firebase project exists but backend integration not implemented. |
| **Cloud Run** | **NOT DEPLOYED** | Deployment target documented in `deployment.md` but no service deployed. |

---

## Detailed Findings

### n8n Installation
- **Version:** 2.35.7 (per npm registry)
- **Install Path:** `C:\Users\Yash\AppData\Roaming\npm\node_modules\n8n\`
- **Binary:** `C:\Users\Yash\AppData\Roaming\npm\node_modules\n8n\bin\n8n`
- **Issue:** Installation has peer dependency warnings but should complete. The `n8n` command is not on PATH yet — will need to run via `npx n8n` or add npm global bin to PATH.
- **Credential Manager:** Available once n8n starts (built-in secure credential storage).
- **Webhook Node:** Native webhook receiver available for Meta WhatsApp webhook verification.

### Existing Project Assets (Ready for Integration)
Located in `C:\Users\Yash\OneDrive\Desktop\BusinessOS\`:

| File | Purpose | Status |
|---|---|---|
| `architecture.md` | System architecture with Mermaid diagram | ✅ Complete |
| `api-contract.md` | Proposed API endpoints for catalogue, quotes, orders | ✅ Complete |
| `whatsapp-integration.md` | WhatsApp integration runbook with safety rules | ✅ Complete |
| `deployment.md` | Cloud Run deployment guide | ✅ Complete |
| `module-data-requirements.md` | Detailed data schemas for all 4 modules | ✅ Complete |
| `design.md` | UI/UX design reference | ✅ Complete |
| `dataflow.md` | Data flow documentation | ✅ Complete |
| `data-model.md` | Data model documentation | ✅ Complete |
| `decisions.md` | Architectural decisions log | ✅ Complete |
| `README.md` | Project overview | ✅ Complete |
| `team-ownership.md` | Team role assignments | ✅ Complete |

### Demo Data (Available for Mock Testing)
Located in `C:\Users\Yash\OneDrive\Desktop\BusinessOS\Data\`:

| File | Module | Records | Notes |
|---|---|---|---|
| `kirana-products.json` | DukaanOS | 60 products | 9 categories, prices in paise, stock quantities |
| `stationery-products.json` | StationeryOS | 51 products | 8 categories, piece/pack/ream/box/set units |
| `clothing-products.json` | ClothingOS | 16 products | 4 categories, size/colour variants in separate file |
| `clothing-variants.json` | ClothingOS | 174 variants | Variant-level stock and pricing |
| `gym-plans.json` | GymOS | 5 plans | Daily/Monthly/Quarterly/Half-Yearly/Annual |

All data marked as `DEMO DATA` — synthetic, fictional prices/stock for hackathon demo.

---

## Blockers Requiring Team Action

| Blocker | Owner | Required For |
|---|---|---|
| Meta Developer account + WhatsApp Business Account setup | **Yash** | Live WhatsApp webhook, outbound messages |
| WhatsApp phone number registration + verification | **Yash** | Production messaging |
| BusinessOS backend API deployment to Cloud Run | **Anjali** | Catalogue lookup, quote creation, order commit |
| Firebase project + Firestore database setup | **Anjali** | Persistent data storage |
| Gemini API key from Google AI Studio | **Yash/Anjali** | Intent classification, response generation |
| n8n instance accessible via HTTPS (for webhook) | **Yash** | Meta webhook callback URL |

---

## Mock-First Development Strategy

Per the master task requirements, we will **build and test everything in mock mode first** (Phase 1 → Stage A) before Meta credentials are ready:

1. **Create n8n workflows as JSON files** — importable, version-controlled
2. **Use manual trigger nodes** for testing instead of live webhook
3. **Mock BusinessOS API responses** using static JSON from demo data files
4. **Test Gemini integration** with placeholder prompts (real API key needed for actual calls)
5. **Validate workflow logic** end-to-end with representative payloads
6. **Document all mocked vs real integrations** clearly

---

## Next Actions

1. **Wait for n8n install to complete** — verify `npx n8n --version` works
2. **Create `.env.example`** with all required credential placeholders
3. **Build workflow JSON files** for all 12 logical workflows
4. **Create credentials setup guide** documenting where each secret goes
5. **Write API integration documentation** mapping workflow calls to `api-contract.md`
6. **Create test payloads** for each module from demo data
7. **Execute Stage A mock tests** once n8n runs

---

## Risk Assessment

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Meta account approval delayed | High | Blocks live testing | Full mock mode covers 90% of logic |
| Backend API not ready | Medium | Blocks real catalogue lookup | Mock responses from demo JSON files |
| Gemini API key not available | Low | Blocks intent classification | Can test with deterministic Code node fallback |
| n8n webhook not HTTPS accessible | High | Meta requires HTTPS callback | Use ngrok/Cloudflare tunnel for local dev |
| Credential leakage in workflow exports | Medium | Security breach | Use n8n credential references only, never inline values |

---

**Report Status:** Phase 1 Environment Discovery — **IN PROGRESS** (n8n installing)  
**Next Phase:** Phase 2 — Credential Architecture + Workflow JSON Creation