#!/usr/bin/env python3
"""
Generate n8n workflow JSON files for BusinessOS WhatsApp Automation
This script creates properly escaped JSON workflow files.
"""

import json
import os

WORKFLOWS_DIR = r"C:\Users\Yash\OneDrive\Desktop\BusinessOS\integrations\n8n\workflows"
os.makedirs(WORKFLOWS_DIR, exist_ok=True)

def write_workflow(filename, workflow):
    path = os.path.join(WORKFLOWS_DIR, filename)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(workflow, f, indent=2, ensure_ascii=False)
    print(f"Created: {filename}")

# =============================================================================
# 01 - WhatsApp Webhook Receiver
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
                "workflowId": "business-message-normalizer",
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
# 02 - Message Normalizer
# =============================================================================
message_normalizer = {
    "name": "BUSINESSOS — Message Normalizer",
    "nodes": [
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
                "workflowId": "business-business-resolver",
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
# 03 - Business Customer Resolver
# =============================================================================
business_resolver = {
    "name": "BUSINESSOS — Customer and Business Resolver",
    "nodes": [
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
                "workflowId": "business-gemini-intent-classifier",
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
        "Resolve Business & Customer": {"main": [[{"node": "Fetch Conversation State", "type": "main", "index": 0}]]},
        "Fetch Conversation State": {"main": [[{"node": "Execute Gemini Intent Classifier", "type": "main", "index": 0}]]}
    },
    "active": False,
    "settings": {"executionOrder": "v1"},
    "meta": {"description": "Resolves the destination business from WhatsApp phone number ID and finds/creates customer record. Fetches conversation state for context-aware processing.", "tags": ["business-resolution", "customer-resolution", "conversation-state"], "version": 1},
    "id": "business-customer-resolver"
}
write_workflow("03-business-customer-resolver.json", business_resolver)

print("\nFirst 3 workflows created successfully!")
print("Run this script again for the remaining workflows...")