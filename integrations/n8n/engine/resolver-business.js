/*
  BUSINESSOS — Customer and business resolver (workflow 03, Telegram)

  Resolves the active business from (in priority order):
    1. an explicit /start <slug>, bare business word, or "switch to <slug>"
    2. the persisted per-chat selection
    3. the business recorded in the last conversation for this chat (recovery)

  This removes the failure mode where a selected GymOS customer sends "prices"
  and receives the global "Please choose the business" menu.

  Customer identity is namespaced by business AND chat:
    demo-business-kirana-001:telegram:123456789
*/

const msg = $json || {};

const BUSINESSES = {
  kirana: {
    businessId: 'demo-business-kirana-001',
    businessType: 'kirana',
    businessName: 'Demo Kirana Store',
    welcome: 'Welcome to Demo Kirana Store! Tell me what groceries you need, or ask about prices and stock.',
    help: 'You can list groceries (for example "2 kg rice and one soap"), ask about a product, or ask for your total.'
  },
  stationery: {
    businessId: 'demo-business-stationery-001',
    businessType: 'stationery',
    businessName: 'Demo Stationery Shop',
    welcome: 'Welcome to Demo Stationery Shop! Tell me the stationery or books you need, or ask about prices and stock.',
    help: 'You can list items (for example "10 notebooks and 5 blue pens"), ask about a brand, or ask for your total.'
  },
  clothing: {
    businessId: 'demo-business-clothing-001',
    businessType: 'clothing',
    businessName: 'Demo Fashion Boutique',
    welcome: 'Welcome to Demo Fashion Boutique! Tell me the garment you are looking for, with size and colour if you know them.',
    help: 'You can ask about a garment, give a size or colour, or request a custom tailored item with your measurements.'
  },
  gym: {
    businessId: 'demo-business-gym-001',
    businessType: 'gym',
    businessName: 'Demo Fitness Center',
    welcome: 'Welcome to Demo Fitness Center! I can help with membership plans, pricing, timings, trials and personal training. What would you like to know?',
    help: 'Ask about membership prices, a 3-month or annual plan, morning batches, a trial session, or personal training.'
  }
};

let selectedSlug = String(msg.selectedSlug || '').trim().toLowerCase();
const requestedSlug = String(msg.requestedSlug || '').trim().toLowerCase();
const stored = msg.storedConversation || null;

// Explicit selection always wins. Otherwise recover from the persisted
// selection or the last conversation record for this chat.
if (requestedSlug && BUSINESSES[requestedSlug]) selectedSlug = requestedSlug;
if (!selectedSlug && stored && BUSINESSES[stored.businessType]) selectedSlug = stored.businessType;

const business = BUSINESSES[selectedSlug] || null;

const selectionMessage = 'Welcome to BusinessOS!\n\nPlease choose the business you want to chat with:\n\n1. DukaanOS - kirana and grocery\n2. StationeryOS - stationery and books\n3. ClothingOS - clothing and fashion\n4. GymOS - gym and fitness\n\nReply with kirana, stationery, clothing or gym.\n\n(You can also open our Telegram link with ?start=kirana, ?start=stationery, ?start=clothing or ?start=gym)';

const base = {
  ...msg,
  selectedBusinessSlug: selectedSlug || null,
  originalMessage: msg.originalMessage || msg.text || ''
};

if (msg.unsupported) {
  return [{
    json: {
      ...base,
      action: 'send_response',
      responseText: 'I can only read text messages right now. Please type your request.',
      needsConfirmation: false
    }
  }];
}

if (msg.invalidSlugRequested) {
  return [{
    json: {
      ...base,
      action: 'send_response',
      responseText: `That business link is not valid.\n\n${selectionMessage}`,
      needsConfirmation: false
    }
  }];
}

if (!business) {
  return [{
    json: {
      ...base,
      action: 'send_response',
      responseText: selectionMessage,
      needsConfirmation: false,
      selectedBusinessSlug: null,
      conversationState: 'IDLE'
    }
  }];
}

const customerChannelId = `telegram:${msg.chatId}`;
const customerId = `${business.businessId}:${customerChannelId}`;

const resolved = {
  ...base,
  businessId: business.businessId,
  businessType: business.businessType,
  businessName: business.businessName,
  customerChannelId,
  customerId,
  customerName: msg.customerName || `Telegram user ${msg.telegramUserId}`,
  // A real phone number stays a separate optional field; it is never the channel identity.
  customerPhone: msg.customerPhone || null,
  conversationKey: customerId,
  resolvedAt: new Date().toISOString()
};

if (msg.selectionRequested) {
  const wasExplicit = Boolean(requestedSlug);
  // A repeat /start or the same business word is a check-in, not a switch. It
  // must not wipe an active cart, order draft or gym enquiry.
  const continuingSameBusiness = msg.selectionChanged !== true && Boolean(msg.storedConversation);
  const selectedText = continuingSameBusiness
    ? `You're currently chatting with ${business.businessName}. ${business.help}`
    : business.welcome;

  if (continuingSameBusiness) {
    return [{
      json: {
        ...resolved,
        action: 'send_response',
        responseText: selectedText,
        needsConfirmation: false,
        // Do not rewrite the saved conversation: keep the active stage, cart
        // and pending confirmation exactly as they were.
        skipStatePersistence: true
      }
    }];
  }

  const conversationStatePatch = {
    schemaVersion: 2,
    businessId: business.businessId,
    businessType: business.businessType,
    businessName: business.businessName,
    customerChannelId,
    customerId,
    customerName: msg.customerName || null,
    conversationState: 'IDLE',
    conversationStage: 'idle',
    intent: 'business_selected',
    entities: {},
    extractedItems: [],
    providedInformation: [],
    missingInformation: [],
    conversationHistory: [],
    lastAssistantResponse: selectedText,
    awaitingConfirmation: false,
    pendingConfirmation: null,
    selectedSlug: business.businessType,
    resetDraft: true
  };

  return [{
    json: {
      ...resolved,
      action: 'send_response',
      responseText: selectedText,
      needsConfirmation: false,
      conversationState: 'IDLE',
      conversationStage: 'idle',
      intent: 'business_selected',
      entities: {},
      lastAssistantResponse: selectedText,
      conversationStatePatch,
      stateOp: 'set_conversation'
    }
  }];
}

return [{
  json: {
    ...resolved,
    stateOp: 'get_conversation',
    action: 'continue',
    selectedBusinessSlug: business.businessType
  }
}];
