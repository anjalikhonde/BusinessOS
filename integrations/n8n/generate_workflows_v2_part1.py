#!/usr/bin/env python3
"""
LEGACY (WhatsApp era) generator for workflows 01-05.

The JSON files under workflows/ are now the source of truth: they were
rewritten by hand for the Telegram migration (workflow 01 is new, 02/03/05
and 13 were restructured). Running this script would overwrite them with the
old WhatsApp definitions, so it is disabled.
"""

import json
import os
import sys

sys.exit(
    "generate_workflows_v2_part1.py is legacy and disabled. "
    "Edit integrations/n8n/workflows/*.json directly and run `npm run validate`."
)

WORKFLOWS_DIR = r"C:\Users\Yash\OneDrive\Desktop\BusinessOS\integrations\n8n\workflows"
os.makedirs(WORKFLOWS_DIR, exist_ok=True)

def write_workflow(filename, workflow):
    path = os.path.join(WORKFLOWS_DIR, filename)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(workflow, f, indent=2, ensure_ascii=False)
    print(f"Created: {filename}")

# =============================================================================
# Helper: Create Execute Workflow Trigger node
# =============================================================================
def make_trigger_node(position=[250, 100]):
    return {
        "parameters": {},
        "id": "execute-workflow-trigger",
        "name": "When Executed by Another Workflow",
        "type": "n8n-nodes-base.executeWorkflowTrigger",
        "typeVersion": 1,
        "position": position
    }

# =============================================================================
# 01 - WhatsApp Webhook Receiver (has Webhook trigger, no Execute trigger needed)
# =============================================================================
webhook_receiver = {
    "name": "BUSINESSOS — WhatsApp Webhook Receiver",
    "nodes": [
        {
            "parameters": {
                "httpMethod": "GET",
                "path": "webhook/whatsapp",
                "responseMode": "responseNode",
                "options": {}
            },
            "id": "webhook-verify-get",
            "name": "WhatsApp Webhook Verification (GET)",
            "type": "n8n-nodes-base.webhook",
            "typeVersion": 2,
            "position": [250, 300],
            "webhookId": "whatsapp-verify"
        },
        {
            "parameters": {
                "httpMethod": "POST",
                "path": "webhook/whatsapp",
                "responseMode": "responseNode",
                "options": {"rawBody": True}
            },
            "id": "webhook-receive-post",
            "name": "WhatsApp Inbound Message (POST)",
            "type": "n8n-nodes-base.webhook",
            "typeVersion": 2,
            "position": [250, 500],
            "webhookId": "whatsapp-inbound"
        },
        {
            "parameters": {
                "conditions": {
                    "string": [{
                        "value1": "={{ $json.query['hub.mode'] }}",
                        "operation": "equal",
                        "value2": "subscribe"
                    }]
                }
            },
            "id": "verify-challenge",
            "name": "Is Subscription Challenge?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [500, 300]
        },
        {
            "parameters": {
                "conditions": {
                    "string": [{
                        "value1": "={{ $json.query['hub.verify_token'] }}",
                        "operation": "equal",
                        "value2": "={{ $credentials.whatsappVerifyToken }}"
                    }]
                }
            },
            "id": "verify-token-match",
            "name": "Verify Token Matches?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [750, 300]
        },
        {
            "parameters": {
                "options": {},
                "respondWith": "text",
                "responseBody": "={{ $json.query['hub.challenge'] }}",
                "responseCode": 200
            },
            "id": "respond-challenge",
            "name": "Return Challenge (200 OK)",
            "type": "n8n-nodes-base.respondToWebhook",
            "typeVersion": 1.1,
            "position": [1000, 200]
        },
        {
            "parameters": {
                "options": {},
                "respondWith": "text",
                "responseBody": "Forbidden: Invalid verify token",
                "responseCode": 403
            },
            "id": "respond-forbidden",
            "name": "Return 403 Forbidden",
            "type": "n8n-nodes-base.respondToWebhook",
            "typeVersion": 1.1,
            "position": [1000, 400]
        },
        {
            "parameters": {
                "options": {},
                "respondWith": "text",
                "responseBody": "Bad Request: Missing challenge",
                "responseCode": 400
            },
            "id": "respond-bad-request",
            "name": "Return 400 Bad Request",
            "type": "n8n-nodes-base.respondToWebhook",
            "typeVersion": 1.1,
            "position": [750, 500]
        },
        {
            "parameters": {
                "functionCode": "/*\n  Meta WhatsApp Webhook Signature Verification\n  Reference: https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/security\n  \n  This is a placeholder implementation. In production, implement HMAC-SHA256\n  verification using the META_APP_SECRET against the raw request body.\n  \n  For now, we log the signature header and proceed.\n  TODO: Implement proper signature verification when Meta credentials are available.\n*/\n\nconst signature = $request.headers['x-hub-signature-256'];\nconst rawBody = $request.rawBody;\n\nconsole.log('Meta Signature Header:', signature);\nconsole.log('Raw Body Length:', rawBody ? rawBody.length : 0);\n\nreturn [{ json: { signatureVerified: false, note: 'Signature verification TODO - implement with META_APP_SECRET' } }];"
            },
            "id": "verify-signature",
            "name": "Verify Meta Signature (TODO)",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [500, 500]
        },
        {
            "parameters": {
                "options": {},
                "respondWith": "json",
                "responseBody": "={{ JSON.stringify({ status: 'accepted', messageId: $json.entry?.[0]?.changes?.[0]?.value?.messages?.[0]?.id || 'unknown' }) }}",
                "responseCode": 200
            },
            "id": "respond-accepted",
            "name": "Acknowledge Receipt (200 OK)",
            "type": "n8n-nodes-base.respondToWebhook",
            "typeVersion": 1.1,
            "position": [1000, 500]
        },
        {
            "parameters": {
                "functionCode": "/*\n  Extract and normalize the inbound WhatsApp message payload\n  into our internal event format for downstream workflows.\n*/\n\nconst entry = $json.entry?.[0];\nconst change = entry?.changes?.[0];\nconst value = change?.value;\nconst messages = value?.messages;\nconst contacts = value?.contacts;\nconst metadata = value?.metadata;\n\nif (!messages || messages.length === 0) {\n  return [{ json: { error: 'No messages in payload', raw: $json } }];\n}\n\nconst msg = messages[0];\nconst contact = contacts?.[0];\n\nconst normalized = {\n  provider: 'whatsapp',\n  providerMessageId: msg.id,\n  businessPhoneNumberId: metadata?.phone_number_id,\n  from: msg.from,\n  messageType: msg.type,\n  text: msg.text?.body || '',\n  interactive: msg.interactive || null,\n  image: msg.image || null,\n  location: msg.location || null,\n  contactName: contact?.profile?.name || null,\n  receivedAt: new Date(parseInt(msg.timestamp) * 1000).toISOString(),\n  rawPayload: $json\n};\n\nreturn [{ json: normalized }];"
            },
            "id": "normalize-message",
            "name": "Normalize Message Payload",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [750, 500]
        },
        {
            "parameters": {
                "workflowId": "message-normalizer",
                "options": {}
            },
            "id": "execute-normalizer",
            "name": "Execute Message Normalizer Workflow",
            "type": "n8n-nodes-base.executeWorkflow",
            "typeVersion": 1.1,
            "position": [1000, 500]
        }
    ],
    "connections": {
        "WhatsApp Webhook Verification (GET)": {"main": [[{"node": "Is Subscription Challenge?", "type": "main", "index": 0}]]},
        "WhatsApp Inbound Message (POST)": {"main": [[{"node": "Verify Meta Signature (TODO)", "type": "main", "index": 0}]]},
        "Is Subscription Challenge?": {"main": [[{"node": "Verify Token Matches?", "type": "main", "index": 0}], [{"node": "Return 400 Bad Request", "type": "main", "index": 0}]]},
        "Verify Token Matches?": {"main": [[{"node": "Return Challenge (200 OK)", "type": "main", "index": 0}], [{"node": "Return 403 Forbidden", "type": "main", "index": 0}]]},
        "Verify Meta Signature (TODO)": {"main": [[{"node": "Normalize Message Payload", "type": "main", "index": 0}]]},
        "Normalize Message Payload": {"main": [[{"node": "Acknowledge Receipt (200 OK)", "type": "main", "index": 0}, {"node": "Execute Message Normalizer Workflow", "type": "main", "index": 0}]]}
    },
    "active": False,
    "settings": {"executionOrder": "v1"},
    "meta": {"description": "Receives Meta WhatsApp Cloud API webhooks. Handles GET verification challenge and POST inbound messages. Normalizes payload and triggers downstream processing.", "tags": ["whatsapp", "webhook", "receiver", "meta"], "version": 1},
    "id": "whatsapp-webhook-receiver"
}
write_workflow("01-whatsapp-webhook-receiver.json", webhook_receiver)

# =============================================================================
# 02 - Message Normalizer (needs Execute Workflow Trigger)
# =============================================================================
message_normalizer = {
    "name": "BUSINESSOS — Message Normalizer",
    "nodes": [
        make_trigger_node([250, 100]),
        {
            "parameters": {
                "functionCode": "/*\n  BUSINESSOS — Message Normalizer\n  \n  This workflow receives the raw normalized message from the webhook receiver\n  and performs additional validation, deduplication, and enrichment.\n  \n  Input: Normalized message from webhook receiver\n  Output: Enriched message ready for intent classification\n*/\n\nconst msg = $json;\n\n// Deduplication check using providerMessageId\n// In production, this would check a persistent store (Redis/Firestore)\n// For mock mode, we'll use a simple in-memory set (resets on workflow restart)\nconst processedIds = global.processedMessageIds || new Set();\nglobal.processedMessageIds = processedIds;\n\nconst messageId = msg.providerMessageId;\nif (processedIds.has(messageId)) {\n  console.log(`Duplicate message detected: ${messageId}`);\n  return [{ json: { ...msg, duplicate: true, action: 'skip' } }];\n}\n\nprocessedIds.add(messageId);\n\n// Keep only last 10000 IDs to prevent memory leak\nif (processedIds.size > 10000) {\n  const first = processedIds.values().next().value;\n  processedIds.delete(first);\n}\n\n// Validate required fields\nconst required = ['providerMessageId', 'businessPhoneNumberId', 'from', 'messageType'];\nconst missing = required.filter(f => !msg[f]);\nif (missing.length > 0) {\n  return [{ json: { ...msg, error: `Missing required fields: ${missing.join(', ')}`, action: 'error' } }];\n}\n\n// Enrich with business context placeholder\n// The Business Resolver workflow will fill this in\nconst enriched = {\n  ...msg,\n  duplicate: false,\n  action: 'process',\n  businessId: null,\n  businessType: null,\n  businessName: null,\n  customerId: null,\n  customerName: msg.contactName,\n  conversationState: 'IDLE',\n  draftQuoteId: null,\n  lastProcessedMessageId: messageId,\n  processedAt: new Date().toISOString()\n};\n\nreturn [{ json: enriched }];"
            },
            "id": "normalize-and-dedup",
            "name": "Normalize, Deduplicate & Enrich",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [250, 300]
        },
        {
            "parameters": {
                "conditions": {
                    "boolean": [{
                        "value1": "={{ $json.duplicate }}",
                        "operation": "true"
                    }]
                }
            },
            "id": "check-duplicate",
            "name": "Is Duplicate?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [500, 300]
        },
        {
            "parameters": {
                "conditions": {
                    "boolean": [{
                        "value1": "={{ !!$json.error }}",
                        "operation": "true"
                    }]
                }
            },
            "id": "check-error",
            "name": "Has Validation Error?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [500, 500]
        },
        {
            "parameters": {
                "functionCode": "/*\n  Handle duplicate message - log and stop processing\n*/\nreturn [{ json: { status: 'duplicate_skipped', providerMessageId: $json.providerMessageId } }];"
            },
            "id": "handle-duplicate",
            "name": "Log Duplicate & Stop",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [750, 200]
        },
        {
            "parameters": {
                "functionCode": "/*\n  Handle validation error - log and stop processing\n*/\nreturn [{ json: { status: 'validation_error', error: $json.error, providerMessageId: $json.providerMessageId } }];"
            },
            "id": "handle-error",
            "name": "Log Error & Stop",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [750, 500]
        },
        {
            "parameters": {
                "workflowId": "business-customer-resolver",
                "options": {}
            },
            "id": "execute-resolver",
            "name": "Execute Business Resolver Workflow",
            "type": "n8n-nodes-base.executeWorkflow",
            "typeVersion": 1.1,
            "position": [750, 300]
        }
    ],
    "connections": {
        "When Executed by Another Workflow": {"main": [[{"node": "Normalize, Deduplicate & Enrich", "type": "main", "index": 0}]]},
        "Normalize, Deduplicate & Enrich": {"main": [[{"node": "Is Duplicate?", "type": "main", "index": 0}]]},
        "Is Duplicate?": {"main": [[{"node": "Log Duplicate & Stop", "type": "main", "index": 0}], [{"node": "Has Validation Error?", "type": "main", "index": 0}]]},
        "Has Validation Error?": {"main": [[{"node": "Log Error & Stop", "type": "main", "index": 0}], [{"node": "Execute Business Resolver Workflow", "type": "main", "index": 0}]]}
    },
    "active": False,
    "settings": {"executionOrder": "v1"},
    "meta": {"description": "Validates, deduplicates, and enriches inbound WhatsApp messages. Checks providerMessageId for idempotency. Triggers Business Resolver workflow.", "tags": ["normalization", "deduplication", "validation"], "version": 1},
    "id": "message-normalizer"
}
write_workflow("02-message-normalizer.json", message_normalizer)

# =============================================================================
# 03 - Business Customer Resolver (needs Execute Workflow Trigger)
# =============================================================================
business_resolver = {
    "name": "BUSINESSOS — Customer and Business Resolver",
    "nodes": [
        make_trigger_node([250, 100]),
        {
            "parameters": {
                "functionCode": "/*\n  BUSINESSOS — Customer and Business Resolver\n  \n  Resolves the destination business from the WhatsApp phone number ID\n  and finds/creates the customer record.\n  \n  In production, this calls the BusinessOS backend API.\n  In mock mode, uses a static mapping from environment config.\n*/\n\nconst msg = $json;\nconst mockMode = process.env.MOCK_MODE === 'true';\n\n// Mock business phone number to business mapping\n// In production, this comes from BusinessOS API: GET /api/businesses/by-phone/{phoneNumberId}\nconst businessMapping = {\n  '1234567890': { businessId: 'demo-business-kirana-001', businessType: 'kirana', businessName: 'Demo Kirana Store' },\n  '0987654321': { businessId: 'demo-business-stationery-001', businessType: 'stationery', businessName: 'Demo Stationery Shop' },\n  '1122334455': { businessId: 'demo-business-clothing-001', businessType: 'clothing', businessName: 'Demo Fashion Boutique' },\n  '5566778899': { businessId: 'demo-business-gym-001', businessType: 'gym', businessName: 'Demo Fitness Center' }\n};\n\nconst phoneNumberId = msg.businessPhoneNumberId;\nconst businessInfo = businessMapping[phoneNumberId] || { businessId: 'demo-business-kirana-001', businessType: 'kirana', businessName: 'Demo Kirana Store (default)' };\n\n// Customer resolution\n// In production: call BusinessOS API to find/create customer by phone\n// POST /api/businesses/{businessId}/customers/find-or-create\nconst customerPhone = msg.from;\nconst customerId = `cust-${customerPhone.replace('+', '').replace(/\\D/g, '').slice(-8)}`;\n\nconst resolved = {\n  ...msg,\n  businessId: businessInfo.businessId,\n  businessType: businessInfo.businessType,\n  businessName: businessInfo.businessName,\n  customerId: customerId,\n  customerPhone: customerPhone,\n  customerName: msg.customerName || `Customer ${customerPhone.slice(-4)}`,\n  resolvedAt: new Date().toISOString()\n};\n\nconsole.log(`Resolved business: ${businessInfo.businessName} (${businessInfo.businessType})`);\nconsole.log(`Resolved customer: ${customerId}`);\n\nreturn [{ json: resolved }];"
            },
            "id": "resolve-business-customer",
            "name": "Resolve Business & Customer",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [250, 300]
        },
        {
            "parameters": {
                "functionCode": "/*\n  Fetch conversation state for this customer-business pair\n  \n  In production, this calls BusinessOS API:\n  GET /api/businesses/{businessId}/conversations/{customerPhone}\n  \n  Returns state object or null if new conversation\n*/\n\nconst msg = $json;\nconst mockMode = process.env.MOCK_MODE === 'true';\n\n// Mock conversation state store (in production: Firestore/Redis)\nconst conversationStore = global.conversationStore || new Map();\nglobal.conversationStore = conversationStore;\n\nconst conversationKey = `${msg.businessId}:${msg.customerPhone}`;\nlet conversationState = conversationStore.get(conversationKey);\n\nif (!conversationState) {\n  conversationState = {\n    businessId: msg.businessId,\n    customerPhone: msg.customerPhone,\n    conversationState: 'IDLE',\n    intent: null,\n    draftQuoteId: null,\n    collectedItems: [],\n    missingInformation: [],\n    lastProcessedMessageId: null,\n    updatedAt: new Date().toISOString()\n  };\n  conversationStore.set(conversationKey, conversationState);\n}\n\nconst enriched = {\n  ...msg,\n  conversationState: conversationState.conversationState,\n  currentIntent: conversationState.intent,\n  draftQuoteId: conversationState.draftQuoteId,\n  collectedItems: conversationState.collectedItems || [],\n  missingInformation: conversationState.missingInformation || [],\n  conversationKey: conversationKey\n};\n\nreturn [{ json: enriched }];"
            },
            "id": "fetch-conversation-state",
            "name": "Fetch Conversation State",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [500, 300]
        },
        {
            "parameters": {
                "workflowId": "gemini-intent-classifier",
                "options": {}
            },
            "id": "execute-intent-classifier",
            "name": "Execute Gemini Intent Classifier",
            "type": "n8n-nodes-base.executeWorkflow",
            "typeVersion": 1.1,
            "position": [750, 300]
        }
    ],
    "connections": {
        "When Executed by Another Workflow": {"main": [[{"node": "Resolve Business & Customer", "type": "main", "index": 0}]]},
        "Resolve Business & Customer": {"main": [[{"node": "Fetch Conversation State", "type": "main", "index": 0}]]},
        "Fetch Conversation State": {"main": [[{"node": "Execute Gemini Intent Classifier", "type": "main", "index": 0}]]}
    },
    "active": False,
    "settings": {"executionOrder": "v1"},
    "meta": {"description": "Resolves the destination business from WhatsApp phone number ID and finds/creates customer record. Fetches conversation state for context-aware processing.", "tags": ["business-resolution", "customer-resolution", "conversation-state"], "version": 1},
    "id": "business-customer-resolver"
}
write_workflow("03-business-customer-resolver.json", business_resolver)

# =============================================================================
# 04 - Gemini Intent Classifier (needs Execute Workflow Trigger)
# =============================================================================
gemini_classifier = {
    "name": "BUSINESSOS — Gemini Intent Classifier",
    "nodes": [
        make_trigger_node([250, 100]),
        {
            "parameters": {
                "functionCode": "/*\n  BUSINESSOS — Gemini Intent Classifier Prompt Builder\n  \n  Builds the structured prompt for Gemini to classify intent\n  and extract structured fields from the customer's message.\n*/\n\nconst msg = $json;\nconst businessType = msg.businessType;\nconst conversationState = msg.conversationState;\nconst customerText = msg.text || '';\nconst interactive = msg.interactive;\n\n// Handle interactive button/list replies\nlet effectiveText = customerText;\nif (interactive) {\n  if (interactive.type === 'button_reply') {\n    effectiveText = `[Button Selected: ${interactive.button_reply.title}] ${interactive.button_reply.id}`;\n  } else if (interactive.type === 'list_reply') {\n    effectiveText = `[List Selected: ${interactive.list_reply.title}] ${interactive.list_reply.id}`;\n  }\n}\n\n// Business-type specific context for Gemini\nconst businessContext = {\n  kirana: { domain: 'grocery/kirana store', units: ['kg', 'g', 'litre', 'ml', 'piece', 'packet', 'pack', 'box'], exampleProducts: ['rice', 'dal', 'oil', 'sugar', 'atta', 'spices', 'milk', 'bread', 'snacks'] },\n  stationery: { domain: 'stationery/books shop', units: ['piece', 'packet', 'box', 'ream', 'set', 'pack'], exampleProducts: ['notebook', 'pen', 'pencil', 'paper', 'register', 'file', 'geometry box', 'art supplies'] },\n  clothing: { domain: 'clothing/fashion store', units: ['piece', 'set'], exampleProducts: ['shirt', 't-shirt', 'jeans', 'kurti', 'dress', 'saree', 'trousers', 'hoodie'], variantAttributes: ['size', 'colour'] },\n  gym: { domain: 'gym/fitness center', units: ['plan', 'month', 'quarter', 'year', 'day'], exampleProducts: ['monthly membership', 'quarterly plan', 'annual plan', 'daily pass'] }\n};\n\nconst ctx = businessContext[businessType] || businessContext.kirana;\n\n// Build the system prompt\nconst systemPrompt = `You are an AI assistant for ${msg.businessName}, a ${ctx.domain} in India.\\nYour job is to classify the customer's intent and extract structured information.\\n\\nBUSINESS CONTEXT:\\n- Business: ${msg.businessName} (${businessType})\\n- Domain: ${ctx.domain}\\n- Common units: ${ctx.units.join(', ')}\\n- Example products/services: ${ctx.exampleProducts.join(', ')}${ctx.variantAttributes ? `\\n- Variant attributes: ${ctx.variantAttributes.join(', ')}` : ''}\\n\\nCONVERSATION STATE: ${conversationState}\\nCURRENT DRAFT ITEMS: ${JSON.stringify(msg.collectedItems || [])}\\nMISSING INFORMATION: ${JSON.stringify(msg.missingInformation || [])}\\n\\nSUPPORTED INTENTS:\\n- greeting: Customer says hello, starts conversation\\n- product_search: Customer wants to find/browse products\\n- price_enquiry: Customer asks for price of specific item\\n- stock_enquiry: Customer asks if item is available/in stock\\n- create_order: Customer wants to buy/order items\\n- order_status: Customer asks about existing order status\\n- membership_enquiry: Customer asks about gym membership plans (gym only)\\n- membership_registration: Customer wants to sign up for membership (gym only)\\n- human_handoff: Customer requests to speak to a human\\n- unknown: Cannot determine intent\\n\\nEXTRACTION RULES:\\n1. Extract items with: productQuery (what customer asked for), quantity, unit\\n2. For clothing: extract size, colour if mentioned\\n3. For gym: extract plan duration if mentioned\\n4. Identify missing required information\\n5. Set requiresClarification=true if critical info missing\\n6. Confidence: 0.0 to 1.0\\n\\nOUTPUT FORMAT (strict JSON only):\\n{\\n  \"intent\": \"create_order\",\\n  \"businessType\": \"${businessType}\",\\n  \"items\": [\\n    {\\n      \"productQuery\": \"rice\",\\n      \"quantity\": 2,\\n      \"unit\": \"kg\",\\n      \"size\": null,\\n      \"colour\": null\\n    }\\n  ],\\n  \"fulfilmentMethod\": null,\\n  \"missingInformation\": [\"size\"],\\n  \"requiresClarification\": true,\\n  \"confidence\": 0.95\\n}\\n\\nIf intent is greeting, return empty items and missingInformation.\\nIf intent is unknown, return empty items and requiresClarification: false.\\nNever invent product IDs, prices, stock, or order IDs.\\n`;\n\nreturn [{ json: { ...msg, systemPrompt, effectiveText } }];"
            },
            "id": "build-gemini-prompt",
            "name": "Build Gemini Prompt",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [250, 300]
        },
        {
            "parameters": {
                "model": "gemini-1.5-pro",
                "options": {
                    "temperature": 0.1,
                    "maxOutputTokens": 1024,
                    "topP": 0.8,
                    "topK": 40
                },
                "prompt": "={{ $json.systemPrompt }}\\n\\nCUSTOMER MESSAGE: {{ $json.effectiveText }}\\n\\nRespond with ONLY the JSON object. No markdown, no explanation.",
                "credentials": {
                    "googleGenerativeAiApi": "Gemini API"
                }
            },
            "id": "gemini-call",
            "name": "Call Gemini API",
            "type": "@n8n/n8n-nodes-langchain.googleGenerativeAi",
            "typeVersion": 1,
            "position": [500, 300],
            "retryOnFail": True,
            "maxTries": 2,
            "waitBetweenTries": 2000
        },
        {
            "parameters": {
                "functionCode": "/*\n  Parse and validate Gemini's JSON response\n*/\n\nconst geminiResponse = $json.text || $json.content || '';\nlet parsed;\n\ntry {\n  const jsonMatch = geminiResponse.match(/\\{[\\s\\S]*\\}/);\n  if (jsonMatch) {\n    parsed = JSON.parse(jsonMatch[0]);\n  } else {\n    throw new Error('No JSON object found in response');\n  }\n} catch (e) {\n  console.error('Failed to parse Gemini response:', e.message);\n  console.error('Raw response:', geminiResponse);\n  \n  // Fallback: deterministic classification for common patterns\n  const text = $json.effectiveText.toLowerCase();\n  let fallbackIntent = 'unknown';\n  let fallbackItems = [];\n  \n  if (text.match(/^(hi|hello|hey|namaste|start)/i)) fallbackIntent = 'greeting';\n  else if (text.match(/order|buy|purchase|want|need|give me/i)) fallbackIntent = 'create_order';\n  else if (text.match(/price|cost|rate|kitne/i)) fallbackIntent = 'price_enquiry';\n  else if (text.match(/stock|available|have|milta/i)) fallbackIntent = 'stock_enquiry';\n  else if (text.match(/status|track|where is/i)) fallbackIntent = 'order_status';\n  else if (text.match(/membership|plan|join|fee/i)) fallbackIntent = 'membership_enquiry';\n  else if (text.match(/human|agent|person|talk to/i)) fallbackIntent = 'human_handoff';\n  \n  const qtyMatch = text.match(/(\\d+)\\s*(kg|g|litre|ml|piece|packet|pack|box|ream|set|size\\s*[smlxl]|[smlxl])\\b/i);\n  if (qtyMatch && fallbackIntent === 'create_order') {\n    fallbackItems = [{\n      productQuery: text.replace(/\\d+\\s*(kg|g|litre|ml|piece|packet|pack|box|ream|set)\\b/gi, '').replace(/^(i want|i need|give me|order|buy)\\s+/i, '').trim(),\n      quantity: parseInt(qtyMatch[1]),\n      unit: qtyMatch[2].toLowerCase(),\n      size: null,\n      colour: null\n    }];\n  }\n  \n  parsed = {\n    intent: fallbackIntent,\n    businessType: $json.businessType,\n    items: fallbackItems,\n    fulfilmentMethod: null,\n    missingInformation: fallbackItems.length > 0 ? [] : ['product', 'quantity'],\n    requiresClarification: fallbackItems.length === 0 && fallbackIntent === 'create_order',\n    confidence: 0.6\n  };\n}\n\nconst required = ['intent', 'businessType', 'items', 'confidence'];\nconst missing = required.filter(f => !(f in parsed));\nif (missing.length > 0) {\n  parsed = { ...parsed, intent: 'unknown', items: [], confidence: 0, missingInformation: ['parse_error'], requiresClarification: false };\n}\n\nif (!Array.isArray(parsed.items)) parsed.items = [];\n\nconst result = {\n  ...$json,\n  geminiRawResponse: geminiResponse,\n  geminiParsed: parsed,\n  intent: parsed.intent,\n  extractedItems: parsed.items,\n  missingInformation: parsed.missingInformation || [],\n  requiresClarification: parsed.requiresClarification || false,\n  confidence: parsed.confidence || 0,\n  classifiedAt: new Date().toISOString()\n};\n\nreturn [{ json: result }];"
            },
            "id": "parse-gemini-response",
            "name": "Parse & Validate Gemini Response",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [750, 300]
        },
        {
            "parameters": {
                "conditions": {
                    "number": [{
                        "value1": "={{ $json.confidence }}",
                        "operation": "largerEqual",
                        "value2": 0.7
                    }]
                }
            },
            "id": "check-confidence",
            "name": "Confidence >= 0.7?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [1000, 300]
        },
        {
            "parameters": {
                "functionCode": "/*\n  Low confidence - ask for clarification\n*/\nreturn [{ json: { ...$json, action: 'clarify', reason: 'Low confidence in intent classification' } }];"
            },
            "id": "low-confidence",
            "name": "Handle Low Confidence",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [1250, 200]
        },
        {
            "parameters": {
                "workflowId": "business-router",
                "options": {}
            },
            "id": "execute-router",
            "name": "Execute Business Router",
            "type": "n8n-nodes-base.executeWorkflow",
            "typeVersion": 1.1,
            "position": [1250, 300]
        }
    ],
    "connections": {
        "When Executed by Another Workflow": {"main": [[{"node": "Build Gemini Prompt", "type": "main", "index": 0}]]},
        "Build Gemini Prompt": {"main": [[{"node": "Call Gemini API", "type": "main", "index": 0}]]},
        "Call Gemini API": {"main": [[{"node": "Parse & Validate Gemini Response", "type": "main", "index": 0}]]},
        "Parse & Validate Gemini Response": {"main": [[{"node": "Confidence >= 0.7?", "type": "main", "index": 0}]]},
        "Confidence >= 0.7?": {"main": [[{"node": "Execute Business Router", "type": "main", "index": 0}], [{"node": "Handle Low Confidence", "type": "main", "index": 0}]]}
    },
    "active": False,
    "settings": {"executionOrder": "v1"},
    "meta": {"description": "Calls Google Gemini API to classify customer intent and extract structured order information. Includes fallback parsing for API failures. Validates confidence threshold.", "tags": ["gemini", "intent-classification", "nlp", "ai"], "version": 1},
    "id": "gemini-intent-classifier"
}
write_workflow("04-gemini-intent-classifier.json", gemini_classifier)

# =============================================================================
# 05 - Business Router (needs Execute Workflow Trigger)
# =============================================================================
business_router = {
    "name": "BUSINESSOS — Business Router",
    "nodes": [
        make_trigger_node([250, 100]),
        {
            "parameters": {
                "functionCode": "/*\n  BUSINESSOS — Business Router\n  \n  Routes the classified intent to the appropriate module-specific workflow\n  based on businessType and intent.\n*/\n\nconst msg = $json;\nconst businessType = msg.businessType;\nconst intent = msg.intent;\n\nconst routeMap = {\n  kirana: { workflowId: 'dukaan-order-workflow', workflowName: 'DukaanOS Order Workflow' },\n  stationery: { workflowId: 'stationery-order-workflow', workflowName: 'StationeryOS Order Workflow' },\n  clothing: { workflowId: 'clothing-order-workflow', workflowName: 'ClothingOS Order Workflow' },\n  gym: { workflowId: 'gym-enquiry-workflow', workflowName: 'GymOS Enquiry Workflow' }\n};\n\nconst route = routeMap[businessType];\n\nif (!route) {\n  return [{ json: { ...msg, error: `Unknown business type: ${businessType}`, action: 'error' } }];\n}\n\nconst noWorkflowIntents = ['greeting', 'human_handoff', 'unknown'];\nif (noWorkflowIntents.includes(intent)) {\n  return [{ json: { ...msg, action: 'handle_directly', route: null } }];\n}\n\nreturn [{ json: { ...msg, route, action: 'route_to_workflow' } }];"
            },
            "id": "determine-route",
            "name": "Determine Route",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [250, 300]
        },
        {
            "parameters": {
                "conditions": {
                    "string": [{
                        "value1": "={{ $json.action }}",
                        "operation": "equal",
                        "value2": "route_to_workflow"
                    }]
                }
            },
            "id": "check-route-action",
            "name": "Route to Module Workflow?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [500, 300]
        },
        {
            "parameters": {
                "workflowId": "={{ $json.route.workflowId }}",
                "options": {}
            },
            "id": "execute-module-workflow",
            "name": "Execute Module Workflow",
            "type": "n8n-nodes-base.executeWorkflow",
            "typeVersion": 1.1,
            "position": [750, 200]
        },
        {
            "parameters": {
                "functionCode": "/*\n  Handle intents that don't need module workflow\n*/\nconst msg = $json;\nlet responseText = '';\n\nswitch (msg.intent) {\n  case 'greeting':\n    responseText = `Welcome to ${msg.businessName}! How can I help you today?`;\n    break;\n  case 'human_handoff':\n    responseText = 'I\\'ll connect you with our team. Please hold on.';\n    break;\n  case 'unknown':\n  default:\n    responseText = `I\\'m not sure I understand. Could you please rephrase? You can ask about products, prices, or place an order.`;\n}\n\nreturn [{ json: { ...msg, action: 'send_response', responseText, needsConfirmation: false } }];"
            },
            "id": "handle-direct-intent",
            "name": "Handle Direct Intent (Greeting/Unknown/Handoff)",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [750, 400]
        },
        {
            "parameters": {
                "workflowId": "whatsapp-response-sender",
                "options": {}
            },
            "id": "execute-response-sender",
            "name": "Execute WhatsApp Response Sender",
            "type": "n8n-nodes-base.executeWorkflow",
            "typeVersion": 1.1,
            "position": [1000, 300]
        }
    ],
    "connections": {
        "When Executed by Another Workflow": {"main": [[{"node": "Determine Route", "type": "main", "index": 0}]]},
        "Determine Route": {"main": [[{"node": "Route to Module Workflow?", "type": "main", "index": 0}]]},
        "Route to Module Workflow?": {"main": [[{"node": "Execute Module Workflow", "type": "main", "index": 0}], [{"node": "Handle Direct Intent (Greeting/Unknown/Handoff)", "type": "main", "index": 0}]]},
        "Execute Module Workflow": {"main": [[{"node": "Execute WhatsApp Response Sender", "type": "main", "index": 0}]]},
        "Handle Direct Intent (Greeting/Unknown/Handoff)": {"main": [[{"node": "Execute WhatsApp Response Sender", "type": "main", "index": 0}]]}
    },
    "active": False,
    "settings": {"executionOrder": "v1"},
    "meta": {"description": "Routes classified intents to the appropriate module-specific workflow (DukaanOS, StationeryOS, ClothingOS, GymOS) based on businessType. Handles greeting/handoff/unknown directly.", "tags": ["routing", "business-router", "module-dispatch"], "version": 1},
    "id": "business-router"
}
write_workflow("05-business-router.json", business_router)

print("\nWorkflows 01-05 created with triggers!")
print("Run part 2 for module workflows...")