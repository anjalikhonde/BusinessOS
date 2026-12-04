# BusinessOS — n8n Workflow Architecture

## Overview

This document describes the complete n8n workflow architecture for the BusinessOS WhatsApp Automation system. The architecture follows a modular, pipeline-based design where each workflow has a single responsibility and communicates via Execute Workflow nodes.

## Workflow Inventory

| # | Workflow File | Workflow ID | Purpose |
|---|---|---|---|
| 1 | `01-whatsapp-webhook-receiver.json` | `whatsapp-webhook-receiver` | Receives Meta WhatsApp webhooks (GET verification + POST inbound) |
| 2 | `02-message-normalizer.json` | `message-normalizer` | Validates, deduplicates, enriches inbound messages |
| 3 | `03-business-customer-resolver.json` | `business-customer-resolver` | Resolves business from phone number ID, finds/creates customer, fetches conversation state |
| 4 | `04-gemini-intent-classifier.json` | `gemini-intent-classifier` | Calls Google Gemini to classify intent and extract structured fields |
| 5 | `05-business-router.json` | `business-router` | Routes to module-specific workflow based on businessType |
| 6 | `06-dukaan-order-workflow.json` | `dukaan-order-workflow` | DukaanOS (Kirana) order handling |
| 7 | `07-stationery-order-workflow.json` | `stationery-order-workflow` | StationeryOS order handling |
| 8 | `08-clothing-order-workflow.json` | `clothing-order-workflow` | ClothingOS order handling with size/colour variants |
| 9 | `09-gym-enquiry-workflow.json` | `gym-enquiry-workflow` | GymOS membership enquiry and lead registration |
| 10 | `10-order-confirmation-handler.json` | `order-confirmation-handler` | Handles Yes/No confirmation for pending orders |
| 11 | `11-whatsapp-response-sender.json` | `whatsapp-response-sender` | Sends responses via WhatsApp Cloud API |
| 12 | `12-error-handler-retry-manager.json` | `error-handler-retry-manager` | Centralized error handling, retries, dead letter queue |

## Architecture Diagram

```mermaid
flowchart TB
    subgraph "Meta WhatsApp Cloud API"
        WA[WhatsApp Customer]
    end

    subgraph "n8n Workflow Layer"
        WR[01 Webhook Receiver<br/>GET verify / POST inbound]
        MN[02 Message Normalizer<br/>Validate, dedup, enrich]
        BR[03 Business Resolver<br/>Business + Customer + State]
        GC[04 Gemini Classifier<br/>Intent + Entity Extraction]
        RT[05 Business Router<br/>Route by businessType]
        
        subgraph "Module Workflows"
            DK[06 DukaanOS<br/>Kirana Orders]
            ST[07 StationeryOS<br/>Stationery Orders]
            CL[08 ClothingOS<br/>Clothing + Variants]
            GY[09 GymOS<br/>Membership Enquiry]
        end
        
        OC[10 Confirmation Handler<br/>Yes/No Processing]
        RS[11 Response Sender<br/>WhatsApp Outbound]
        EH[12 Error Handler<br/>Retry + Dead Letter]
    end

    subgraph "External Services"
        GM[Google Gemini API]
        BO[BusinessOS Backend API]
        FS[(Firestore)]
        WC[WhatsApp Cloud API]
    end

    WA -->|Webhook| WR
    WR -->|GET: challenge| WA
    WR -->|POST: normalized| MN
    MN -->|Valid message| BR
    BR -->|Resolved context| GC
    GC -->|Structured intent| RT
    RT -->|kirana| DK
    RT -->|stationery| ST
    RT -->|clothing| CL
    RT -->|gym| GY
    RT -->|greeting/handoff| RS
    
    DK -->|Response ready| RS
    ST -->|Response ready| RS
    CL -->|Response ready| RS
    GY -->|Response ready| RS
    
    RS -->|Send message| WC
    WC -->|Delivery| WA
    
    GC -.->|API call| GM
    DK -.->|Catalogue/Orders| BO
    ST -.->|Catalogue/Orders| BO
    CL -.->|Catalogue/Orders| BO
    GY -.->|Plans/Leads| BO
    BO -.->|Read/Write| FS
    
    MN -.->|Error| EH
    GC -.->|Error| EH
    DK -.->|Error| EH
    ST -.->|Error| EH
    CL -.->|Error| EH
    GY -.->|Error| EH
    RS -.->|Error| EH
    
    OC -.->|Confirmation| DK
    OC -.->|Confirmation| ST
    OC -.->|Confirmation| CL
```

## Data Flow Description

### 1. Inbound Message Flow
```
WhatsApp Customer
    │
    ▼
Meta WhatsApp Cloud API (webhook POST)
    │
    ▼
n8n Webhook Receiver (01)
    ├── GET /webhook/whatsapp → Returns hub.challenge for verification
    └── POST /webhook/whatsapp → Normalizes payload, verifies signature (TODO)
    │
    ▼
Message Normalizer (02)
    ├── Deduplication check (providerMessageId)
    ├── Validation (required fields)
    └── Enrichment (adds placeholder fields)
    │
    ▼
Business & Customer Resolver (03)
    ├── Map businessPhoneNumberId → businessId, businessType, businessName
    ├── Find/create customer by phone
    └── Fetch conversation state (IDLE, COLLECTING_ITEMS, AWAITING_CONFIRMATION, etc.)
    │
    ▼
Gemini Intent Classifier (04)
    ├── Build context-aware prompt with business type, conversation state
    ├── Call Gemini API (gemini-1.5-pro, temperature 0.1)
    ├── Parse JSON response with fallback parsing
    └── Validate confidence ≥ 0.7
    │
    ▼
Business Router (05)
    ├── Route by businessType to module workflow
    └── Handle greeting/handoff/unknown directly
```

### 2. Module Workflow Processing

Each module workflow (06-09) follows a similar pattern:
```
Module Workflow
    ├── Search catalogue for extracted items
    ├── Handle ambiguities (not found, multiple matches, stock issues)
    ├── For orders: Generate summary → Await confirmation
    ├── For enquiries: Return product/price/stock info
    └── On confirmation: Commit order / Create lead
    │
    ▼
WhatsApp Response Sender (11)
    ├── Format response text
    ├── Send via WhatsApp Cloud API (mock or production)
    └── Update conversation state
```

### 3. Confirmation Flow
```
Customer sends "Yes"/"No"
    │
    ▼
Order Confirmation Handler (10)
    ├── Parse affirmative/negative keywords (multi-language)
    ├── If Yes: Set customerConfirmation=true, trigger module workflow with commit
    ├── If No: Cancel order, clear draft, return to IDLE
    └── If unclear: Re-prompt for Yes/No
    │
    ▼
Module Workflow (commit path) → Response Sender → WhatsApp
```

### 4. Error Handling Flow
```
Any workflow error
    │
    ▼
Error Handler (12)
    ├── Classify error (transient, rate_limit, auth, validation, gemini, not_found)
    ├── Determine retry with exponential backoff
    │   ├── Retry: Wait → Re-execute (max 3)
    │   └── Max retries exceeded → Dead letter
    ├── Dead letter: Log for manual review, notify admin, notify customer
    └── Non-retryable: Log, notify customer of issue
```

## Conversation States

| State | Description | Valid Transitions |
|-------|-------------|-------------------|
| `IDLE` | No active conversation | → `COLLECTING_ITEMS`, `PLAN_ENQUIRY`, `CLARIFYING_PRODUCT` |
| `COLLECTING_ITEMS` | Customer adding items to order | → `CLARIFYING_PRODUCT`, `CLARIFYING_QUANTITY`, `AWAITING_CONFIRMATION` |
| `CLARIFYING_PRODUCT` | Resolving ambiguous/not-found product | → `COLLECTING_ITEMS`, `IDLE` |
| `CLARIFYING_QUANTITY` | Resolving quantity/stock issues | → `COLLECTING_ITEMS`, `AWAITING_CONFIRMATION` |
| `COLLECTING_VARIANTS` | Clothing: waiting for size/colour | → `COLLECTING_ITEMS`, `AWAITING_CONFIRMATION` |
| `AWAITING_CONFIRMATION` | Order summary sent, waiting Yes/No | → `ORDER_COMMITTING`, `IDLE` (cancel) |
| `ORDER_COMMITTING` | Committing order to backend | → `ORDER_CONFIRMED`, `IDLE` (error) |
| `ORDER_CONFIRMED` | Order committed successfully | → `IDLE` |
| `PLAN_ENQUIRY` | Gym: customer asking about plans | → `PLAN_SELECTION`, `IDLE` |
| `PLAN_SELECTION` | Gym: customer choosing plan | → `COLLECTING_NAME`, `IDLE` |
| `COLLECTING_NAME` | Gym: collecting lead name | → `COLLECTING_PHONE` |
| `COLLECTING_PHONE` | Gym: collecting lead phone | → `ENQUIRY_COMPLETED` |
| `ENQUIRY_COMPLETED` | Gym: lead created | → `IDLE` |
| `HUMAN_HANDOFF` | Escalated to human | → (manual) |

## Idempotency & Deduplication

- **Provider Message ID**: Every inbound WhatsApp message has a unique `providerMessageId` (wamid.*)
- **In-Memory Set**: Mock mode uses `global.processedMessageIds` Set (resets on restart)
- **Production**: Should use Redis/Firestore with TTL for persistence across restarts
- **Idempotency Key**: Order commitment uses `providerMessageId` as idempotency key

## Mock vs Production Mode

| Component | Mock Mode | Production Mode |
|-----------|-----------|-----------------|
| **BusinessOS API** | Embedded demo data (JSON in workflow) | HTTP calls to Cloud Run backend |
| **Gemini API** | Fallback deterministic parsing | Real Gemini API calls |
| **WhatsApp Send** | Console log only | Meta Cloud API HTTP POST |
| **Conversation State** | In-memory Map | Firestore/Redis via BusinessOS API |
| **Deduplication** | In-memory Set | Redis/Firestore with TTL |

Set `MOCK_MODE=true` in environment to enable mock behavior.

## Deployment Notes

1. **Import Order**: Import workflows in numerical order (01-12) due to Execute Workflow references
2. **Credentials**: Configure in n8n Credential Manager before activating
3. **Webhook URL**: Set `WHATSAPP_WEBHOOK_URL` in `.env` (must be HTTPS for Meta)
4. **n8n Base URL**: Set `N8N_BASE_URL` for Execute Workflow nodes to resolve
5. **Active Workflows**: Only activate 01 (Webhook Receiver) initially; others are called via Execute Workflow

## Scaling Considerations

- **Stateless Workers**: All workflows are stateless; state stored externally
- **Queue-Based**: For high volume, replace Execute Workflow with message queue (Redis/RabbitMQ)
- **Rate Limiting**: Implement at webhook receiver and WhatsApp sender
- **Monitoring**: Add logging to Cloud Logging / n8n execution logs