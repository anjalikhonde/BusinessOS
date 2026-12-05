/*
  BUSINESSOS — Merge persisted conversation state into the event (workflow 03)

  Only state belonging to the same business + chat key is applied, so a Telegram
  user can talk to more than one business without mixing drafts or orders.
  Recovery is explicit: if the chat selection was lost but the conversation
  record exists, the resolver has already switched to the conversation's
  business before this node runs.
*/

const msg = $json || {};
const state = msg.storedConversation || null;

const emptyEntities = () => ({ measurements: {}, items: [] });

if (!state || (state.businessId && state.businessId !== msg.businessId)) {
  return [{
    json: {
      ...msg,
      conversationState: 'IDLE',
      conversationStage: 'idle',
      entities: emptyEntities(),
      conversationHistory: [],
      providedInformation: [],
      inferredInformation: [],
      missingInformation: [],
      pendingConfirmation: null,
      awaitingConfirmation: false,
      lastAssistantResponse: null,
      lastIntent: null,
      conversationStateSource: 'new'
    }
  }];
}

const entities = {
  ...emptyEntities(),
  ...(state.entities || {})
};
if (!Array.isArray(entities.items) || entities.items.length === 0) {
  entities.items = Array.isArray(state.extractedItems) ? state.extractedItems : [];
}

return [{
  json: {
    ...msg,
    conversationState: state.conversationState || 'IDLE',
    conversationStage: state.conversationStage || 'idle',
    currentIntent: state.intent || null,
    lastIntent: state.intent || null,
    draftQuoteId: state.draftQuoteId || null,
    collectedItems: state.collectedItems || state.extractedItems || [],
    missingInformation: state.missingInformation || [],
    providedInformation: state.providedInformation || [],
    inferredInformation: state.inferredInformation || [],
    leadData: state.leadData || {},
    entities,
    measurements: entities.measurements || {},
    conversationHistory: state.conversationHistory || [],
    lastAssistantResponse: state.lastAssistantResponse || null,
    awaitingConfirmation: Boolean(state.awaitingConfirmation || state.conversationState === 'AWAITING_CONFIRMATION'),
    pendingConfirmation: state.pendingConfirmation || null,
    pendingResolvedItems: state.resolvedItems || [],
    pendingAmbiguity: state.pendingAmbiguity || null,
    pendingTotalPaise: typeof state.totalPaise === 'number' ? state.totalPaise : null,
    extractedItems: (state.extractedItems && state.extractedItems.length > 0)
      ? state.extractedItems
      : (Array.isArray(entities.items) ? entities.items : (msg.extractedItems || [])),
    conversationKey: state.conversationKey || msg.conversationKey,
    conversationStateSource: 'persisted'
  }
}];
