# BusinessOS — n8n Workflow Architecture

## Overview

This document describes the complete n8n workflow architecture for the BusinessOS Telegram Automation system. The architecture follows a modular, pipeline-based design where each workflow has a single responsibility and communicates via Execute Workflow nodes.

## Workflow Inventory

| # | Workflow File | Workflow ID | Purpose |
|---|---|---|---|
| 1 | `01-telegram-inbound-processing.json` | `telegram-inbound-processing` | Receives Telegram updates (long-poll webhook registered by n8n) |
| 2 | `02-message-normalizer.json` | `message-normalizer` | Validates, deduplicates, enriches inbound messages |
| 3 | `03-business-customer-resolver.json` | `business-customer-resolver` | Resolves business from `/start <slug>` selection, builds namespaced customer identity, fetches conversation state |
| 4 | `04-gemini-intent-classifier.json` | `gemini-intent-classifier` | Calls Google Gemini to classify intent and extract structured fields |
| 5 | `05-business-router.json` | `business-router` | Routes to module workflow, intercepts Yes/No confirmations, answers greetings directly |
| 6 | `06-dukaan-order-workflow.json` | `dukaan-order-workflow` | DukaanOS (Kirana) order handling |
| 7 | `07-stationery-order-workflow.json` | `stationery-order-workflow` | StationeryOS order handling |
| 8 | `08-clothing-order-workflow.json` | `clothing-order-workflow` | ClothingOS order handling with size/colour variants |
| 9 | `09-gym-enquiry-workflow.json` | `gym-enquiry-workflow` | GymOS membership enquiry and lead registration |
| 10 | `10-order-confirmation-handler.json` | `order-confirmation-handler` | Handles Yes/No confirmation for pending orders |
| 11 | `11-telegram-response-sender.json` | `whatsapp-response-sender` | Sends responses via Telegram (workflow ID kept for existing references) |
| 12 | `12-error-handler-retry-manager.json` | `error-handler-retry-manager` | Centralized error handling, retries, dead letter queue |
| 13 | `13-conversation-state-store.json` | `conversation-state-store` | Persistent conversation/selection store using n8n static data |

## Architecture Diagram

```mermaid
flowchart TB
    subgraph "Telegram"
        TG[Telegram Customer]
        API[Telegram Bot API]
    end

    subgraph "n8n Workflow Layer"
        WR[01 Telegram Inbound<br/>Trigger + normalize]
        MN[02 Message Normalizer<br/>Validate, dedup]
        BR[03 Business Resolver<br/>Selection + Identity + State]
        GC[04 Gemini Classifier<br/>Intent + Entity Extraction]
        RT[05 Business Router<br/>Route by businessType]
        
        subgraph "Module Workflows"
            DK[06 DukaanOS<br/>Kirana Orders]
            ST[07 StationeryOS<br/>Stationery Orders]
            CL[08 ClothingOS<br/>Clothing + Variants]
            GY[09 GymOS<br/>Membership Enquiry]
        end
        
        OC[10 Confirmation Handler<br/>Yes/No Processing]
        RS[11 Response Sender<br/>Telegram Outbound]
        EH[12 Error Handler<br/>Retry + Dead Letter]
        CS[13 Conversation State Store<br/>Static data]
    end

    subgraph "External Services"
        GM[Google Gemini API]
        BO[BusinessOS Backend API - not deployed]
        FS[(Firestore - future)]
    end

    TG -->|message| API
    API -->|update| WR
    WR -->|normalized| MN
    MN -->|Valid message| BR
    BR -->|Resolved context| GC
    BR <-->|selection / state| CS
    GC -->|Structured intent| RT
    RT -->|kirana| DK
    RT -->|stationery| ST
    RT -->|clothing| CL
    RT -->|gym| GY
    RT -->|yes/no while AWAITING_CONFIRMATION| OC
    RT -->|greeting/handoff| RS
    
    DK -->|Response ready| RS
    ST -->|Response ready| RS
    CL -->|Response ready| RS
    GY -->|Response ready| RS
    OC -->|Confirmation| DK
    OC -->|Confirmation| ST
    OC -->|Confirmation| CL
    
    RS -->|sendMessage| API
    API -->|reply| TG
    RS <-->|state after send| CS
    
    GC -.->|API call| GM
    DK -.->|Catalogue/Orders - mock| BO
    ST -.->|Catalogue/Orders - mock| BO
    CL -.->|Catalogue/Orders - mock| BO
    GY -.->|Plans/Leads - mock| BO
    BO -.->|Read/Write| FS
    
    MN -.->|Error| EH
    GC -.->|Error| EH
    DK -.->|Error| EH
    ST -.->|Error| EH
    CL -.->|Error| EH
    GY -.->|Error| EH
    RS -.->|Error| EH
```

## Data Flow Description

### 1. Inbound Message Flow
```
Telegram Customer
    │
    ▼
Telegram Bot API (update object)
    │
    ▼
Telegram Trigger (01)
    ├── Emits the whole update: update_id, message.chat.id, message.from.id, message.text
    └── Passes it to the normalizer code node
    │
    ▼
Message Normalizer (02)
    ├── Validation (text update, chat id present)
    ├── Deduplication on update_id (persisted in workflow 13)
    └── Enrichment (adds business metadata placeholders)
    │
    ▼
Business & Customer Resolver (03)
    ├── Reads /start <slug> (kirana|stationery|clothing|gym) and stores the selection per chat
    ├── Builds customerId = "{businessId}:telegram:{from.id}"
    ├── Asks the user to choose a business if none is selected (no kirana default)
    └── Fetches conversation state from workflow 13
    │
    ▼
Gemini Intent Classifier (04)
    ├── Build context-aware prompt with business type, conversation state
    ├── Calls Gemini only when GEMINI_API_KEY is set and MOCK_MODE=false
    ├── Parses JSON response with fallback parsing
    └── Deterministic mock classifier otherwise (labelled as mock in output)
    │
    ▼
Business Router (05)
    ├── Detects Yes/No while state is AWAITING_CONFIRMATION → workflow 10
    ├── Route by businessType to module workflow
    └── Handle greeting/handoff/unknown directly
```

### 2. Module Workflow Processing

Each module workflow (06-09) follows a similar pattern:
```
Module Workflow
    ├── Search catalogue for extracted items (embedded demo catalogue)
    ├── Handle ambiguities (not found, multiple matches, stock issues)
    ├── For orders: Generate summary → Await confirmation
    ├── For enquiries: Return product/price/stock info
    └── On confirmation: Commit order / Create lead (SIMULATED — no backend yet)
    │
    ▼
Telegram Response Sender (11)
    ├── Formats response text (plain text, Markdown disabled)
    ├── Sends via Telegram Bot API
    └── After a successful send, stores the new conversation state via workflow 13
```

### 3. Confirmation Flow
```
Customer sends "Yes"/"No"
    │
    ▼
Business Router (05)
    ├── If conversationState != AWAITING_CONFIRMATION → normal intent routing
    └── If AWAITING_CONFIRMATION and text matches yes/no → workflow 10
    │
    ▼
Order Confirmation Handler (10)
    ├── Parse affirmative/negative keywords (multi-language, Yes/No/Haan/Nahi)
    ├── If Yes: set customerConfirmation=true, re-enter owning module workflow (commit path)
    ├── If No: cancel order, clear draft, return to IDLE
    └── If unclear: re-prompt for Yes/No
    │
    ▼
Module Workflow (commit path) → Response Sender → Telegram
```

### 4. Error Handling Flow
```
Any workflow error
    │
    ▼
Error Handler (12)
    ├── Classify error (transient, rate_limit, auth, validation, gemini, not_found)
    ├── Determine retry with exponential backoff
    │   ├── Retry: record retry decision (automatic re-execution not implemented)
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

- **Update ID**: Every Telegram update has a unique `update_id`
- **Persistent Store**: Workflow 13 keeps processed `update_id`s in n8n workflow static data (`$getWorkflowStaticData('global')`)
- **Limitation**: two updates processed in the same instant can both pass the dedupe check (single-process static data, no transaction). Upgrade to Firestore/Redis with a unique-key write when the backend exists.
- **Idempotency Key**: Order commitment should use `update_id` as idempotency key once orders are persisted

## Mock vs Production Mode

| Component | Mock Mode | Production Mode |
|-----------|-----------|-----------------|
| **BusinessOS API** | Embedded demo catalogue (JSON in workflow) | HTTP calls to Cloud Run backend (not deployed) |
| **Gemini API** | Deterministic classifier (output marked mock) | Real Gemini call when `GEMINI_API_KEY` set and `MOCK_MODE=false` |
| **Order commit / leads** | Simulated, labelled "Simulated demo order" in the reply | Persist via BusinessOS API |
| **Telegram Send** | Real send is possible; tests never call the API | Telegram Bot API |
| **Conversation State** | n8n static data via workflow 13 | Firestore/Redis via BusinessOS API |
| **Deduplication** | n8n static data (workflow 13) | Redis/Firestore with TTL |

Set `MOCK_MODE=false` plus `GEMINI_API_KEY` to switch the classifier to real Gemini; the order/lead mock is hard-coded until a backend endpoint exists.

## Deployment Notes

1. **Import Order**: Import workflows in numerical order (01-13) due to Execute Workflow references
2. **Credentials**: Add one **Telegram API** credential and select it on the trigger (01) and sender (11)
3. **Webhook URL**: n8n must be reachable over public HTTPS (`WEBHOOK_URL`); Telegram cannot reach localhost
4. **n8n Base URL**: Set `N8N_BASE_URL` for Execute Workflow nodes to resolve
5. **Active Workflows**: Only activate 01 (Telegram Trigger); 02-13 are called via Execute Workflow
6. **Deep links**: share `https://t.me/<bot>?start=kirana|stationery|clothing|gym`

## Scaling Considerations

- **State Handling**: Workflows are stateless except 13, which owns n8n static data; move that store to Firestore/Redis before scaling to multiple n8n instances
- **Queue-Based**: For high volume, replace Execute Workflow with message queue (Redis/RabbitMQ)
- **Rate Limiting**: Telegram limits ~30 messages/second per bot; implement throttling at the sender
- **Monitoring**: Add logging to Cloud Logging / n8n execution logs