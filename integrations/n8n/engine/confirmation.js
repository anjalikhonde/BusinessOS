/*
  BUSINESSOS — Confirmation handler (workflow 10)

  Handles contextual yes/no, confirmation and cancellation. "Yes" re-enters the
  owning module with the persisted draft exactly once. "No" clears the draft.
  Gym confirmations create a membership enquiry/lead, not a product order.
*/

const msg = $json || {};
const text = String(msg.text || msg.originalMessage || '').toLowerCase().trim();
const conversationState = msg.conversationState;
const intent = String(msg.intent || '');
const awaiting = Boolean(
  conversationState === 'AWAITING_CONFIRMATION' ||
  msg.awaitingConfirmation ||
  msg.pendingConfirmation
);

const affirmative = ['yes', 'y', 'yeah', 'yep', 'sure', 'ok', 'okay', 'confirm', 'haan', 'han', 'bilkul', 'theek hai', 'thik hai', 'correct', 'go ahead', 'proceed'];
const negative = ['no', 'n', 'nope', 'nah', 'cancel', 'dont', "don't", 'nahi', 'nhi', 'mat karo', 'cancel karo', 'not now', 'change my mind'];

const isAffirmative = ['confirm_order', 'order_confirmation', 'confirm'].includes(intent) ||
  affirmative.some(w => text === w || text.startsWith(w + ' '));
const isNegative = ['cancel_order', 'cancel', 'cancellation'].includes(intent) ||
  negative.some(w => text === w || text.startsWith(w + ' '));

if (!awaiting && !isNegative) {
  return [{ json: { ...msg, action: 'ignore', responseText: '', reason: 'Not awaiting confirmation' } }];
}

const businessType = msg.businessType || msg.module || 'kirana';

if (isAffirmative) {
  const moduleWorkflowIds = {
    kirana: 'dukaan-order-workflow',
    stationery: 'stationery-order-workflow',
    clothing: 'clothing-order-workflow',
    gym: 'gym-enquiry-workflow'
  };
  const workflowId = moduleWorkflowIds[businessType] || null;

  if (!workflowId) {
    return [{
      json: {
        ...msg,
        action: 'send_response',
        responseText: "There's nothing to confirm right now.",
        needsConfirmation: false,
        conversationState: 'IDLE'
      }
    }];
  }

  return [{
    json: {
      ...msg,
      action: 'commit_order',
      intent: businessType === 'gym' ? 'membership_registration' : 'create_order',
      customerConfirmation: true,
      // Module workflows commit only from AWAITING_CONFIRMATION + customerConfirmation.
      conversationState: 'AWAITING_CONFIRMATION',
      awaitingConfirmation: false,
      targetWorkflowId: workflowId
    }
  }];
}

const cancelledText = businessType === 'gym'
  ? 'No problem — I have cancelled this membership request. Let me know if you want to look at a plan again.'
  : 'No problem, your order has been cancelled. Let me know if you want to start a new one.';

return [{
  json: {
    ...msg,
    action: 'cancel_order',
    customerConfirmation: false,
    responseText: cancelledText,
    needsConfirmation: false,
    conversationState: 'IDLE',
    conversationStage: 'cancelled',
    draftQuoteId: null,
    collectedItems: [],
    extractedItems: [],
    entities: { ...(msg.entities || {}), items: [] },
    pendingConfirmation: null,
    awaitingConfirmation: false,
    resetDraft: true
  }
}];
