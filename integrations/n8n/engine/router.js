/*
  BUSINESSOS — Business Router (workflow 05)

  Routes a validated understanding result to:
  - the order confirmation handler (contextual yes/no or cancellation)
  - the owning module workflow (including short follow-ups in a non-idle state)
  - a business-specific direct answer (greeting / repeat / handoff / fallback)

  A module is always selected from the persisted business type, never guessed
  from the message text.
*/

const msg = $json || {};
const businessType = msg.businessType;
const intent = String(msg.intent || 'unknown');
const text = String(msg.text || msg.originalMessage || '').trim().toLowerCase();

const routeMap = {
  kirana: { workflowId: 'dukaan-order-workflow', workflowName: 'DukaanOS Order Workflow' },
  stationery: { workflowId: 'stationery-order-workflow', workflowName: 'StationeryOS Order Workflow' },
  clothing: { workflowId: 'clothing-order-workflow', workflowName: 'ClothingOS Order Workflow' },
  gym: { workflowId: 'gym-enquiry-workflow', workflowName: 'GymOS Enquiry Workflow' }
};

const affirmative = /^(yes|y|yeah|yep|sure|ok|okay|confirm|haan|han|bilkul|theek\s+hai|thik\s+hai|go\s+ahead|proceed)\b/i;
const negative = /^(no|n|nope|nah|cancel|don'?t|dont|nahi|nhi|not\s+now|mat\s+karo|cancel\s+karo)\b/i;
const awaiting = Boolean(
  msg.awaitingConfirmation ||
  msg.conversationState === 'AWAITING_CONFIRMATION' ||
  msg.pendingConfirmation
);

const confirmationIntent = ['confirm_order', 'order_confirmation', 'confirm'].includes(intent) || affirmative.test(text);
const cancellationIntent = ['cancel_order', 'cancel', 'cancellation'].includes(intent) || negative.test(text) || /\b(i\s+changed\s+my\s+mind|never\s+mind|forget\s+it|rehne\s+do)\b/i.test(text);

if (awaiting && (confirmationIntent || cancellationIntent)) {
  return [{
    json: {
      ...msg,
      intent: cancellationIntent ? 'cancel_order' : 'order_confirmation',
      route: { workflowId: 'order-confirmation-handler', workflowName: 'Order Confirmation Handler' },
      action: 'route_to_workflow'
    }
  }];
}

// A cancellation while a draft is active must also reach the confirmation
// handler, even if the state is not literally AWAITING_CONFIRMATION.
if (cancellationIntent && msg.conversationState && msg.conversationState !== 'IDLE') {
  return [{
    json: {
      ...msg,
      intent: 'cancel_order',
      route: { workflowId: 'order-confirmation-handler', workflowName: 'Order Confirmation Handler' },
      action: 'route_to_workflow'
    }
  }];
}

// Contextual follow-up handling: a short reply in an active conversation stays
// in the module even if the model is unsure. This is what keeps "medium",
// "two", "in blue", "1", "add two more" in the right flow.
if (intent !== 'repeat_response' &&
    msg.conversationState && msg.conversationState !== 'IDLE' &&
    businessType && routeMap[businessType]) {
  return [{ json: { ...msg, route: routeMap[businessType], action: 'route_to_workflow' } }];
}

const route = routeMap[businessType];
if (!route) {
  return [{ json: { ...msg, error: `Unknown business type: ${businessType}`, action: 'error' } }];
}

const noWorkflowIntents = ['greeting', 'human_handoff', 'unknown', 'repeat_response'];
if (noWorkflowIntents.includes(intent)) {
  return [{ json: { ...msg, action: 'handle_directly', route: null } }];
}

return [{ json: { ...msg, route, action: 'route_to_workflow' } }];
