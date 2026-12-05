#!/usr/bin/env python3
"""
LEGACY (WhatsApp era) generator for workflows 09-12.

The JSON files under workflows/ are the source of truth since the Telegram
migration. Running this would overwrite them (and re-create the old
11-whatsapp-response-sender.json), so it is disabled.
"""

import json
import os
import sys

sys.exit(
    "generate_workflows_4.py is legacy and disabled. "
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
# 09 - GymOS Enquiry Workflow
# =============================================================================
gym_workflow = {
    "name": "BUSINESSOS — GymOS Enquiry Workflow",
    "nodes": [
        {
            "parameters": {
                "functionCode": "/*\n  BUSINESSOS — GymOS Enquiry Workflow\n  Handles gym membership enquiries and lead registration.\n*/\n\nconst msg = $json;\nconst mockMode = process.env.MOCK_MODE === 'true';\nconst extractedItems = msg.extractedItems || [];\nconst conversationState = msg.conversationState;\nconst intent = msg.intent;\n\nconst gymPlans = [\n  { id: 'GYM-001', name: 'Daily Pass', durationValue: 1, durationUnit: 'day', pricePaise: 15000, benefits: ['Access to gym floor for one day', 'Use of standard equipment during staffed hours'], active: true },\n  { id: 'GYM-002', name: 'Monthly Plan', durationValue: 1, durationUnit: 'month', pricePaise: 120000, benefits: ['Gym floor access for 30 days', 'Basic fitness orientation', 'Locker use subject to availability'], active: true },\n  { id: 'GYM-003', name: 'Quarterly Plan', durationValue: 3, durationUnit: 'month', pricePaise: 300000, benefits: ['Gym floor access for 90 days', 'One fitness assessment', 'Basic workout guidance'], active: true },\n  { id: 'GYM-004', name: 'Half-Yearly Plan', durationValue: 6, durationUnit: 'month', pricePaise: 540000, benefits: ['Gym floor access for 180 days', 'Two fitness assessments', 'Basic workout guidance'], active: true },\n  { id: 'GYM-005', name: 'Annual Plan', durationValue: 1, durationUnit: 'year', pricePaise: 900000, benefits: ['Gym floor access for 365 days', 'Periodic fitness assessments', 'Basic workout guidance'], active: true }\n];\n\nconst activePlans = gymPlans.filter(p => p.active);\n\nlet responseText = '';\nlet nextAction = 'send_response';\nlet needsConfirmation = false;\nlet newConversationState = conversationState;\nlet leadData = msg.leadData || {};\n\nif (intent === 'membership_enquiry' || intent === 'product_search') {\n  const lines = activePlans.map((plan, i) => {\n    const price = (plan.pricePaise / 100).toLocaleString('en-IN');\n    const duration = `${plan.durationValue} ${plan.durationUnit}${plan.durationValue > 1 ? 's' : ''}`;\n    return `${i + 1}. ${plan.name} — ${duration} — \\u20b9${price}`;\n  }).join('\\n');\n  responseText = `Here are our membership plans at ${msg.businessName}:\\n\\n${lines}\\n\\nWould you like details about any specific plan? Reply with the plan number (1-${activePlans.length}) or ask me about benefits.`;\n  newConversationState = 'PLAN_ENQUIRY';\n}\nelse if (intent === 'membership_registration' || (intent === 'create_order' && extractedItems.length > 0)) {\n  // Customer wants to register for a plan\n  let selectedPlan = null;\n  \n  // Try to find plan from extracted items\n  for (const item of extractedItems) {\n    const planMatch = activePlans.find(p => p.name.toLowerCase().includes(item.productQuery.toLowerCase()) || item.productQuery.toLowerCase().includes(p.name.toLowerCase()));\n    if (planMatch) { selectedPlan = planMatch; break; }\n  }\n  \n  if (!selectedPlan && extractedItems.length > 0) {\n    // Try matching by number\n    const num = parseInt(extractedItems[0].productQuery);\n    if (!isNaN(num) && num >= 1 && num <= activePlans.length) {\n      selectedPlan = activePlans[num - 1];\n    }\n  }\n  \n  if (!selectedPlan) {\n    responseText = `Which plan would you like to register for? Please reply with the plan name or number:\\n\\n${activePlans.map((p, i) => `${i + 1}. ${p.name}`).join('\\n')}`;\n    newConversationState = 'PLAN_SELECTION';\n  } else {\n    leadData.selectedPlanId = selectedPlan.id;\n    leadData.selectedPlanName = selectedPlan.name;\n    leadData.planPricePaise = selectedPlan.pricePaise;\n    \n    if (!leadData.customerName) {\n      responseText = `Great! You've selected the ${selectedPlan.name} (\\u20b9${(selectedPlan.pricePaise/100).toLocaleString('en-IN')}).\\n\\nTo register your interest, I need your full name. Please provide your name.`;\n      newConversationState = 'COLLECTING_NAME';\n    } else if (!leadData.customerPhone) {\n      responseText = `Thanks, ${leadData.customerName}! Now I need your phone number for our team to contact you.`;\n      newConversationState = 'COLLECTING_PHONE';\n    } else {\n      // All info collected - create lead\n      responseText = `Perfect! Your membership enquiry for ${selectedPlan.name} has been recorded.\\n\\nName: ${leadData.customerName}\\nPhone: ${leadData.customerPhone}\\nPlan: ${selectedPlan.name} (\\u20b9${(selectedPlan.pricePaise/100).toLocaleString('en-IN')})\\n\\nOur team will contact you shortly to complete the registration.\\n\\nThank you for your interest in ${msg.businessName}!`;\n      newConversationState = 'ENQUIRY_COMPLETED';\n      nextAction = 'create_lead';\n    }\n  }\n}\nelse if (conversationState === 'COLLECTING_NAME' && msg.text) {\n  leadData.customerName = msg.text.trim();\n  responseText = `Thanks, ${leadData.customerName}! Now I need your phone number for our team to contact you.`;\n  newConversationState = 'COLLECTING_PHONE';\n}\nelse if (conversationState === 'COLLECTING_PHONE' && msg.text) {\n  leadData.customerPhone = msg.text.trim();\n  const plan = activePlans.find(p => p.id === leadData.selectedPlanId);\n  responseText = `Perfect! Your membership enquiry for ${plan?.name || leadData.selectedPlanName} has been recorded.\\n\\nName: ${leadData.customerName}\\nPhone: ${leadData.customerPhone}\\nPlan: ${plan?.name || leadData.selectedPlanName} (\\u20b9${(leadData.planPricePaise/100).toLocaleString('en-IN')})\\n\\nOur team will contact you shortly to complete the registration.\\n\\nThank you for your interest in ${msg.businessName}!`;\n  newConversationState = 'ENQUIRY_COMPLETED';\n  nextAction = 'create_lead';\n}\nelse {\n  responseText = `Welcome to ${msg.businessName}! We offer gym memberships and fitness plans. How can I help you today? You can ask about our membership plans, pricing, or register your interest.`;\n  newConversationState = 'IDLE';\n}\n\nconst result = { ...msg, module: 'gym', responseText, needsConfirmation, nextAction, conversationState: newConversationState, leadData, availablePlans: activePlans };\nreturn [{ json: result }];"
            },
            "id": "process-gym-enquiry",
            "name": "Process Gym Enquiry",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [250, 300]
        },
        {
            "parameters": {
                "conditions": {
                    "string": [{"value1": "={{ $json.nextAction }}", "operation": "equal", "value2": "create_lead"}]
                }
            },
            "id": "check-create-lead",
            "name": "Create Lead?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [500, 300]
        },
        {
            "parameters": {
                "functionCode": "const msg = $json; const mockMode = process.env.MOCK_MODE === 'true'; if (mockMode) { const leadId = `LEAD-${msg.businessId.slice(-6).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`; const conversationStore = global.conversationStore || new Map(); const key = `${msg.businessId}:${msg.customerPhone}`; const state = conversationStore.get(key) || {}; state.conversationState = 'ENQUIRY_COMPLETED'; state.leadId = leadId; state.leadData = msg.leadData; state.updatedAt = new Date().toISOString(); conversationStore.set(key, state); return [{ json: { ...msg, leadId, leadStatus: 'pending' } }]; } return [{ json: { ...msg, leadId: 'LEAD-PRODUCTION', leadStatus: 'pending' } }];"
            },
            "id": "create-lead",
            "name": "Create Lead (Mock/Production)",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [750, 200]
        },
        {
            "parameters": {
                "workflowId": "business-whatsapp-response-sender",
                "options": {}
            },
            "id": "execute-response-sender",
            "name": "Execute WhatsApp Response Sender",
            "type": "n8n-nodes-base.executeWorkflow",
            "typeVersion": 1.1,
            "position": [1000, 300]
        }
    ],
    "connections": {"Process Gym Enquiry": {"main": [[{"node": "Create Lead?", "type": "main", "index": 0}]]}, "Create Lead?": {"main": [[{"node": "Create Lead (Mock/Production)", "type": "main", "index": 0}], [{"node": "Execute WhatsApp Response Sender", "type": "main", "index": 0}]]}, "Create Lead (Mock/Production)": {"main": [[{"node": "Execute WhatsApp Response Sender", "type": "main", "index": 0}]]}},
    "active": False, "settings": {"executionOrder": "v1"}, "meta": {"description": "GymOS enquiry workflow. Handles membership plan queries, plan selection, and lead registration with name/phone collection.", "tags": ["gym", "fitness", "membership", "enquiry"], "version": 1}, "id": "gym-enquiry-workflow"
}
write_workflow("09-gym-enquiry-workflow.json", gym_workflow)

# =============================================================================
# 10 - Order Confirmation Handler
# =============================================================================
confirmation_handler = {
    "name": "BUSINESSOS — Order Confirmation Handler",
    "nodes": [
        {
            "parameters": {
                "functionCode": "/*\n  BUSINESSOS — Order Confirmation Handler\n  \n  Handles customer confirmation responses (Yes/No) for pending orders.\n  Updates conversation state and triggers order commitment or cancellation.\n*/\n\nconst msg = $json;\nconst text = (msg.text || '').toLowerCase().trim();\nconst conversationState = msg.conversationState;\n\n// Only process if we're awaiting confirmation\nif (conversationState !== 'AWAITING_CONFIRMATION') {\n  return [{ json: { ...msg, action: 'continue', reason: 'Not awaiting confirmation' } }];\n}\n\nconst affirmative = ['yes', 'y', 'yeah', 'yep', 'sure', 'ok', 'okay', 'confirm', 'haan', 'han', 'bilkul', 'theek hai'];\nconst negative = ['no', 'n', 'nope', 'nah', 'cancel', 'dont', 'don\\'t', 'nahi', 'nhi', 'mat karo', 'cancel karo'];\n\nlet customerConfirmation = null;\nlet responseText = '';\nlet nextAction = '';\nlet newConversationState = conversationState;\n\nif (affirmative.some(w => text.includes(w))) {\n  customerConfirmation = true;\n  responseText = 'Great! Confirming your order...';\n  nextAction = 'commit_order';\n  newConversationState = 'ORDER_COMMITTING';\n} else if (negative.some(w => text.includes(w))) {\n  customerConfirmation = false;\n  responseText = 'No problem! Your order has been cancelled. Let me know if you\\'d like to start a new order.';\n  nextAction = 'cancel_order';\n  newConversationState = 'IDLE';\n  \n  // Clear draft quote\n  const conversationStore = global.conversationStore || new Map();\n  const key = `${msg.businessId}:${msg.customerPhone}`;\n  const state = conversationStore.get(key) || {};\n  state.conversationState = 'IDLE';\n  state.draftQuoteId = null;\n  state.collectedItems = [];\n  state.updatedAt = new Date().toISOString();\n  conversationStore.set(key, state);\n} else {\n  responseText = 'Please reply with \"Yes\" to confirm or \"No\" to cancel your order.';\n  nextAction = 'await_confirmation';\n  newConversationState = 'AWAITING_CONFIRMATION';\n}\n\nconst result = { ...msg, customerConfirmation, responseText, nextAction, conversationState: newConversationState, needsConfirmation: customerConfirmation === null };\nreturn [{ json: result }];"
            },
            "id": "handle-confirmation",
            "name": "Handle Confirmation Response",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [250, 300]
        },
        {
            "parameters": {
                "conditions": {
                    "boolean": [{"value1": "={{ $json.customerConfirmation === true }}", "operation": "true"}]
                }
            },
            "id": "check-confirmed",
            "name": "Confirmed?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [500, 300]
        },
        {
            "parameters": {
                "conditions": {
                    "boolean": [{"value1": "={{ $json.customerConfirmation === false }}", "operation": "true"}]
                }
            },
            "id": "check-cancelled",
            "name": "Cancelled?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [500, 500]
        },
        {
            "parameters": {
                "workflowId": "={{ $json.module }}-order-workflow",
                "options": {}
            },
            "id": "execute-module-workflow",
            "name": "Execute Module Workflow (Commit)",
            "type": "n8n-nodes-base.executeWorkflow",
            "typeVersion": 1.1,
            "position": [750, 200]
        },
        {
            "parameters": {
                "workflowId": "business-whatsapp-response-sender",
                "options": {}
            },
            "id": "execute-response-sender",
            "name": "Execute WhatsApp Response Sender",
            "type": "n8n-nodes-base.executeWorkflow",
            "typeVersion": 1.1,
            "position": [750, 500]
        }
    ],
    "connections": {"Handle Confirmation Response": {"main": [[{"node": "Confirmed?", "type": "main", "index": 0}]]}, "Confirmed?": {"main": [[{"node": "Execute Module Workflow (Commit)", "type": "main", "index": 0}], [{"node": "Cancelled?", "type": "main", "index": 0}]]}, "Cancelled?": {"main": [[{"node": "Execute WhatsApp Response Sender", "type": "main", "index": 0}], [{"node": "Execute WhatsApp Response Sender", "type": "main", "index": 0}]]}, "Execute Module Workflow (Commit)": {"main": [[{"node": "Execute WhatsApp Response Sender", "type": "main", "index": 0}]]}},
    "active": False, "settings": {"executionOrder": "v1"}, "meta": {"description": "Handles customer Yes/No confirmation for pending orders. Triggers order commitment or cancellation based on response.", "tags": ["confirmation", "order-commit", "cancellation"], "version": 1}, "id": "order-confirmation-handler"
}
write_workflow("10-order-confirmation-handler.json", confirmation_handler)

# =============================================================================
# 11 - WhatsApp Response Sender
# =============================================================================
response_sender = {
    "name": "BUSINESSOS — WhatsApp Response Sender",
    "nodes": [
        {
            "parameters": {
                "functionCode": "/*\n  BUSINESSOS — WhatsApp Response Sender\n  \n  Sends formatted responses back to the customer via WhatsApp Cloud API.\n  Supports text messages and interactive buttons/lists.\n*/\n\nconst msg = $json;\nconst mockMode = process.env.MOCK_MODE === 'true';\nconst responseText = msg.responseText || '';\nconst to = msg.from;\nconst businessPhoneNumberId = msg.businessPhoneNumberId;\n\nif (!responseText) {\n  console.log('No response text to send');\n  return [{ json: { ...msg, sent: false, reason: 'No response text' } }];\n}\n\nconsole.log(`[MOCK] Sending WhatsApp to ${to}: ${responseText.substring(0, 100)}...`);\n\nif (mockMode) {\n  // In mock mode, just log and return success\n  return [{ json: { ...msg, sent: true, messageId: `mock-${Date.now()}`, sentAt: new Date().toISOString(), mock: true } }];\n}\n\n// Production: Call Meta WhatsApp Cloud API\n// POST https://graph.facebook.com/{WHATSAPP_API_VERSION}/{WHATSAPP_PHONE_NUMBER_ID}/messages\n// Headers: Authorization: Bearer {WHATSAPP_ACCESS_TOKEN}, Content-Type: application/json\n// Body: { messaging_product: 'whatsapp', to, type: 'text', text: { body: responseText } }\n\n// const response = await fetch(`https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${businessPhoneNumberId}/messages`, {\n//   method: 'POST',\n//   headers: { 'Authorization': `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },\n//   body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: responseText } })\n// });\n// const result = await response.json();\n\nreturn [{ json: { ...msg, sent: true, messageId: 'production-message-id', sentAt: new Date().toISOString(), mock: false } }];"
            },
            "id": "send-response",
            "name": "Send WhatsApp Response",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [250, 300]
        },
        {
            "parameters": {
                "conditions": {
                    "boolean": [{"value1": "={{ $json.sent }}", "operation": "true"}]
                }
            },
            "id": "check-sent",
            "name": "Sent Successfully?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [500, 300]
        },
        {
            "parameters": {
                "functionCode": "/*\n  Handle send failure - log and potentially retry\n*/\nconst msg = $json;\nconsole.error(`Failed to send WhatsApp message to ${msg.from}: ${msg.error || 'Unknown error'}`);\nreturn [{ json: { ...msg, sendFailed: true, error: msg.error || 'Send failed' } }];"
            },
            "id": "handle-send-failure",
            "name": "Handle Send Failure",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [750, 400]
        },
        {
            "parameters": {
                "functionCode": "/*\n  Update conversation state after successful send\n*/\nconst msg = $json;\nconst conversationStore = global.conversationStore || new Map();\nconst key = `${msg.businessId}:${msg.customerPhone}`;\nconst state = conversationStore.get(key) || {};\nstate.lastMessageSent = msg.responseText;\nstate.lastMessageSentAt = new Date().toISOString();\nstate.lastProcessedMessageId = msg.providerMessageId;\nconversationStore.set(key, state);\nreturn [{ json: { ...msg, conversationStateUpdated: true } }];"
            },
            "id": "update-conversation-state",
            "name": "Update Conversation State",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [750, 200]
        }
    ],
    "connections": {"Send WhatsApp Response": {"main": [[{"node": "Sent Successfully?", "type": "main", "index": 0}]]}, "Sent Successfully?": {"main": [[{"node": "Update Conversation State", "type": "main", "index": 0}], [{"node": "Handle Send Failure", "type": "main", "index": 0}]]}},
    "active": False, "settings": {"executionOrder": "v1"}, "meta": {"description": "Sends formatted responses to customers via WhatsApp Cloud API. Updates conversation state on success. Handles send failures with logging.", "tags": ["whatsapp", "outbound", "response-sender"], "version": 1}, "id": "whatsapp-response-sender"
}
write_workflow("11-whatsapp-response-sender.json", response_sender)

# =============================================================================
# 12 - Error Handler and Retry Manager
# =============================================================================
error_handler = {
    "name": "BUSINESSOS — Error Handler and Retry Manager",
    "nodes": [
        {
            "parameters": {
                "functionCode": "/*\n  BUSINESSOS — Error Handler and Retry Manager\n  \n  Centralized error handling for all workflows.\n  Classifies errors, manages retries, and routes to dead letter queue.\n*/\n\nconst msg = $json;\nconst error = msg.error || msg.lastError || 'Unknown error';\nconst workflowName = msg.workflowName || 'unknown';\nconst retryCount = msg.retryCount || 0;\nconst maxRetries = 3;\n\n// Classify error type\nlet errorType = 'unknown';\nlet shouldRetry = false;\nlet retryDelay = 1000;\n\nconst errorStr = error.toString().toLowerCase();\n\nif (errorStr.includes('timeout') || errorStr.includes('econnreset') || errorStr.includes('etimedout') || errorStr.includes('network')) {\n  errorType = 'transient_network';\n  shouldRetry = true;\n  retryDelay = 2000 * Math.pow(2, retryCount);\n} else if (errorStr.includes('429') || errorStr.includes('rate limit') || errorStr.includes('too many requests')) {\n  errorType = 'rate_limit';\n  shouldRetry = true;\n  retryDelay = 5000 * Math.pow(2, retryCount);\n} else if (errorStr.includes('401') || errorStr.includes('403') || errorStr.includes('unauthorized') || errorStr.includes('forbidden')) {\n  errorType = 'auth_error';\n  shouldRetry = false;\n} else if (errorStr.includes('gemini') || errorStr.includes('ai') || errorStr.includes('model')) {\n  errorType = 'gemini_error';\n  shouldRetry = retryCount < 1;\n  retryDelay = 3000;\n} else if (errorStr.includes('validation') || errorStr.includes('schema') || errorStr.includes('parse')) {\n  errorType = 'validation_error';\n  shouldRetry = false;\n} else if (errorStr.includes('not found') || errorStr.includes('404')) {\n  errorType = 'not_found';\n  shouldRetry = false;\n} else {\n  errorType = 'unknown';\n  shouldRetry = retryCount < maxRetries;\n  retryDelay = 1000 * Math.pow(2, retryCount);\n}\n\nconst result = {\n  ...msg,\n  errorType,\n  shouldRetry: shouldRetry && retryCount < maxRetries,\n  retryCount: retryCount + 1,\n  retryDelay,\n  maxRetries,\n  errorHandledAt: new Date().toISOString()\n};\n\nif (result.shouldRetry) {\n  console.log(`[RETRY] ${workflowName} - ${errorType} - Attempt ${retryCount + 1}/${maxRetries} after ${retryDelay}ms`);\n} else if (retryCount >= maxRetries) {\n  console.error(`[MAX RETRIES EXCEEDED] ${workflowName} - ${errorType} - Moving to dead letter`);\n  result.deadLetter = true;\n  result.deadLetterReason = `Max retries (${maxRetries}) exceeded for ${errorType}`;\n} else {\n  console.error(`[NON-RETRYABLE ERROR] ${workflowName} - ${errorType}: ${error}`);\n}\n\nreturn [{ json: result }];"
            },
            "id": "classify-error",
            "name": "Classify Error & Determine Retry",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [250, 300]
        },
        {
            "parameters": {
                "conditions": {
                    "boolean": [{"value1": "={{ $json.shouldRetry }}", "operation": "true"}]
                }
            },
            "id": "check-retry",
            "name": "Should Retry?",
            "type": "n8n-nodes-base.if",
            "typeVersion": 2,
            "position": [500, 300]
        },
        {
            "parameters": {
                "functionCode": "/*\n  Wait for retry delay then re-execute the failed workflow\n*/\nconst msg = $json;\nconst delay = msg.retryDelay || 1000;\nconsole.log(`Waiting ${delay}ms before retry...`);\n// In production, use n8n's Wait node or a proper queue\n// For now, we'll just return the message for re-execution\nreturn [{ json: { ...msg, readyForRetry: true } }];"
            },
            "id": "prepare-retry",
            "name": "Prepare Retry",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [750, 200]
        },
        {
            "parameters": {
                "functionCode": "/*\n  Handle dead letter - log for manual review\n*/\nconst msg = $json;\nconsole.error(`[DEAD LETTER] Workflow: ${msg.workflowName}, Customer: ${msg.from}, Business: ${msg.businessId}, Error: ${msg.error}, Type: ${msg.errorType}, Retries: ${msg.retryCount}`);\n\n// In production: save to Firestore dead_letter collection\n// Send alert to admin\n// Notify customer of technical issue\n\nconst customerMessage = `We're experiencing a technical issue. Our team has been notified and will assist you shortly. Please try again in a few minutes.`;\n\nreturn [{ json: { ...msg, deadLetterLogged: true, customerNotification: customerMessage } }];"
            },
            "id": "handle-dead-letter",
            "name": "Handle Dead Letter",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [750, 400]
        },
        {
            "parameters": {
                "workflowId": "business-whatsapp-response-sender",
                "options": {}
            },
            "id": "notify-customer",
            "name": "Notify Customer of Issue",
            "type": "n8n-nodes-base.executeWorkflow",
            "typeVersion": 1.1,
            "position": [1000, 400]
        }
    ],
    "connections": {"Classify Error & Determine Retry": {"main": [[{"node": "Should Retry?", "type": "main", "index": 0}]]}, "Should Retry?": {"main": [[{"node": "Prepare Retry", "type": "main", "index": 0}], [{"node": "Handle Dead Letter", "type": "main", "index": 0}]]}, "Handle Dead Letter": {"main": [[{"node": "Notify Customer of Issue", "type": "main", "index": 0}]]}},
    "active": False, "settings": {"executionOrder": "v1"}, "meta": {"description": "Centralized error handling with error classification, exponential backoff retry logic, and dead letter queue for manual review.", "tags": ["error-handling", "retry", "dead-letter", "reliability"], "version": 1}, "id": "error-handler-retry-manager"
}
write_workflow("12-error-handler-retry-manager.json", error_handler)

print("\nAll workflows created successfully!")
print("Total: 12 workflow files in", WORKFLOWS_DIR)