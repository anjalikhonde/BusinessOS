/*
  BUSINESSOS — Capture the Telegram send result and build the state patch
  (workflow 11, node "Capture Telegram Response")

  State is written only after a successful send. The patch is a merge, never a
  replace, so a short follow-up cannot erase previously collected details.
  It also appends the customer/assistant turns to conversation history.
*/

const telegramResponse = $json || {};
const original = $('Prepare Telegram Response').first().json;
const result = telegramResponse.result || {};

const sent = telegramResponse.ok !== false && Boolean(result && result.message_id);
const errorMessage = telegramResponse.error && (telegramResponse.error.message || telegramResponse.error);
const nowIso = new Date().toISOString();

const incomingPatch = original.conversationStatePatch && typeof original.conversationStatePatch === 'object'
  ? original.conversationStatePatch
  : {};

// Invalid links, unsupported media and repeat "same business" check-ins must
// not overwrite an active conversation with empty defaults. Only write state
// when the response actually carries state or an explicit patch.
const hasExplicitPatch = Object.keys(incomingPatch).length > 0;
const hasStateFields = original.conversationState != null
  || original.intent != null
  || original.entities != null
  || Array.isArray(original.extractedItems);
const shouldPersist = original.skipStatePersistence !== true && (hasExplicitPatch || hasStateFields);

if (!shouldPersist) {
  return [{
    json: {
      ...original,
      sent,
      telegramMessageId: sent ? String(result.message_id) : null,
      sentAt: nowIso,
      sendError: sent ? null : (errorMessage || 'Telegram send failed'),
      conversationStatePatch: null,
      stateOp: 'noop'
    }
  }];
}

const customerText = original.originalMessage || original.text || '';
const history = Array.isArray(incomingPatch.conversationHistory)
  ? [...incomingPatch.conversationHistory]
  : (Array.isArray(original.conversationHistory) ? [...original.conversationHistory] : []);

if (customerText) {
  const last = history[history.length - 1];
  if (!last || last.role !== 'customer' || last.text !== customerText) {
    history.push({ role: 'customer', text: customerText, at: nowIso, intent: original.intent || null });
  }
}
if (original.responseText) {
  const last = history[history.length - 1];
  if (!last || last.role !== 'assistant' || last.text !== original.responseText) {
    history.push({ role: 'assistant', text: original.responseText, at: nowIso });
  }
}

const entities = {
  ...(incomingPatch.entities || {}),
  ...(original.entities || {}),
  items: original.extractedItems || incomingPatch.extractedItems || (original.entities && original.entities.items) || []
};

const conversationState = original.conversationState || incomingPatch.conversationState || 'IDLE';
const needsConfirmation = Boolean(
  original.needsConfirmation ||
  original.awaitingConfirmation ||
  conversationState === 'AWAITING_CONFIRMATION'
);

const conversationStatePatch = {
  ...incomingPatch,
  schemaVersion: 2,
  businessId: original.businessId || incomingPatch.businessId || null,
  businessType: original.businessType || incomingPatch.businessType || null,
  businessName: original.businessName || incomingPatch.businessName || null,
  customerId: original.customerId || incomingPatch.customerId || null,
  customerChannelId: original.customerChannelId || incomingPatch.customerChannelId || null,
  conversationKey: original.conversationKey || incomingPatch.conversationKey || null,
  conversationState,
  conversationStage: original.conversationStage || incomingPatch.conversationStage || 'enquiry',
  intent: original.intent || incomingPatch.intent || null,
  module: original.module || incomingPatch.module || null,
  entities,
  extractedItems: original.extractedItems || incomingPatch.extractedItems || [],
  collectedItems: original.collectedItems || incomingPatch.collectedItems || [],
  resolvedItems: original.resolvedItems || incomingPatch.resolvedItems || [],
  pendingAmbiguity: original.pendingAmbiguity || incomingPatch.pendingAmbiguity || null,
  pendingConfirmation: original.pendingConfirmation || incomingPatch.pendingConfirmation || null,
  awaitingConfirmation: needsConfirmation,
  missingInformation: original.missingInformation || incomingPatch.missingInformation || [],
  providedInformation: original.providedInformation || incomingPatch.providedInformation || [],
  inferredInformation: original.inferredInformation || incomingPatch.inferredInformation || [],
  totalPaise: typeof original.totalPaise === 'number' ? original.totalPaise : (incomingPatch.totalPaise || null),
  leadData: original.leadData || incomingPatch.leadData || null,
  conversationHistory: history.slice(-30),
  lastAssistantResponse: original.responseText || incomingPatch.lastAssistantResponse || null,
  selectedSlug: original.businessType || incomingPatch.selectedSlug || null,
  lastOrderId: original.orderId || incomingPatch.lastOrderId || null,
  lastMessageSent: original.responseText || null,
  lastMessageSentAt: nowIso,
  lastProcessedMessageId: original.providerMessageId || original.updateId || incomingPatch.lastProcessedMessageId || null
};

if (original.resetDraft === true || incomingPatch.resetDraft === true) {
  conversationStatePatch.resetDraft = true;
}

return [{
  json: {
    ...original,
    sent,
    telegramMessageId: sent ? String(result.message_id) : null,
    sentAt: nowIso,
    sendError: sent ? null : (errorMessage || 'Telegram send failed'),
    conversationStatePatch,
    stateOp: 'set_conversation'
  }
}];
