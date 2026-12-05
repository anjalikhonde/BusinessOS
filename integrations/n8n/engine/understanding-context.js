/*
  BUSINESSOS — Conversation understanding: context and prompt builder
  (workflow 04, node "Build Gemini Prompt")

  One central understanding step for every message. It gives Gemini:
  - the active business and module-specific domain rules
  - the persisted conversation state (entities, cart, missing slots, stage)
  - the recent conversation history and last assistant response
  - the original customer message, untouched

  Gemini must return structured JSON. The deterministic mock below uses the
  same contract, so mock mode exercises the same merge/validation path.
*/

const msg = $json || {};
const businessType = msg.businessType || 'kirana';
const customerText = String(msg.text || '');
const originalMessage = String(msg.originalMessage || customerText);

const businessContext = {
  kirana: {
    domain: 'grocery/kirana store',
    responseStyle: 'shopkeeper helping with a grocery basket',
    units: ['kg', 'g', 'litre', 'ml', 'piece', 'packet', 'pack', 'box', 'dozen'],
    exampleProducts: ['rice', 'dal', 'oil', 'sugar', 'atta', 'milk', 'soap', 'maggi', 'butter'],
    intents: ['greeting', 'product_search', 'price_enquiry', 'stock_enquiry', 'create_order', 'order_status', 'human_handoff', 'unknown'],
    slots: ['products', 'quantity', 'unit'],
    guidance: 'Maintain a grocery cart. "add two more", "remove the milk" and "make rice 5 kg" update the existing cart. Ask only for genuinely missing product or quantity information. Never invent prices or stock.'
  },
  stationery: {
    domain: 'stationery/books shop',
    responseStyle: 'stationery shop assistant',
    units: ['piece', 'packet', 'box', 'ream', 'set', 'pack', 'dozen'],
    exampleProducts: ['notebook', 'pen', 'pencil', 'paper', 'register', 'geometry box', 'classmate notebook'],
    intents: ['greeting', 'product_search', 'price_enquiry', 'stock_enquiry', 'create_order', 'order_status', 'human_handoff', 'unknown'],
    slots: ['products', 'quantity', 'unit'],
    guidance: 'Maintain an order basket. "make notebooks 20" and "add two more pens" update the existing basket. Ask only for missing product or quantity information. Never invent prices or stock.'
  },
  clothing: {
    domain: 'clothing/fashion store',
    responseStyle: 'fashion boutique assistant',
    units: ['piece', 'set'],
    exampleProducts: ['shirt', 't-shirt', 'jeans', 'kurti', 'dress', 'saree', 'trousers', 'hoodie'],
    variantAttributes: ['size', 'colour'],
    measurementFields: ['chestBust', 'waist', 'hips', 'shoulder'],
    intents: ['greeting', 'product_search', 'price_enquiry', 'stock_enquiry', 'create_order', 'provide_measurement', 'order_status', 'human_handoff', 'unknown'],
    slots: ['product', 'quantity', 'size', 'colour'],
    guidance: 'Ready-made clothing needs size and colour, not body measurements. Only a custom/tailored item needs measurements. For custom items ask for one missing measurement at a time (chest/bust first, then waist; hips and shoulder are optional). Preserve measurement units and allow corrections. Never invent prices or availability.'
  },
  gym: {
    domain: 'gym/fitness center',
    responseStyle: 'fitness membership adviser',
    units: ['day', 'month', 'quarter', 'year'],
    exampleProducts: ['daily pass', 'monthly plan', 'quarterly plan', 'half-yearly plan', 'annual plan'],
    intents: ['greeting', 'membership_enquiry', 'membership_registration', 'price_enquiry', 'product_search', 'human_handoff', 'unknown'],
    slots: ['membershipPlan', 'membershipDuration', 'customerName', 'preferredStartDate'],
    guidance: 'This is a gym. Never use grocery, cart, product or order language. "prices" means membership prices. Extract membership duration, plan, name, preferred start date, workout timing, personal-training interest and trial interest. Never invent trainer availability or prices. Registration is a membership enquiry/lead, not a product order.'
  }
};

const ctx = businessContext[businessType] || businessContext.kirana;
const history = Array.isArray(msg.conversationHistory) ? msg.conversationHistory.slice(-12) : [];
const pending = msg.pendingConfirmation || null;
const entities = msg.entities || {};

const contextSnapshot = {
  businessType,
  businessName: msg.businessName || null,
  conversationState: msg.conversationState || 'IDLE',
  conversationStage: msg.conversationStage || 'idle',
  currentIntent: msg.currentIntent || msg.lastIntent || null,
  awaitingConfirmation: Boolean(msg.awaitingConfirmation || msg.conversationState === 'AWAITING_CONFIRMATION'),
  pendingConfirmation: pending,
  entities,
  cartItems: Array.isArray(msg.extractedItems) ? msg.extractedItems : (Array.isArray(entities.items) ? entities.items : []),
  missingInformation: Array.isArray(msg.missingInformation) ? msg.missingInformation : [],
  providedInformation: Array.isArray(msg.providedInformation) ? msg.providedInformation : [],
  lastAssistantResponse: msg.lastAssistantResponse || null,
  leadData: msg.leadData || {}
};

const systemPrompt = `You are BusinessOS, the conversational assistant for ${msg.businessName || 'a local business'} in India.
Business type: ${businessType} (${ctx.domain}).
Your job is to UNDERSTAND the customer's latest message in the context of the ongoing conversation and return structured JSON. You are not the final response writer.

BUSINESS RULES
- Domain: ${ctx.domain}
- Common units: ${ctx.units.join(', ')}
- Example products/services: ${ctx.exampleProducts.join(', ')}
- Supported intents: ${ctx.intents.join(', ')}
- Required slots: ${ctx.slots.join(', ')}
- ${ctx.guidance}
${ctx.variantAttributes ? `- Variant attributes: ${ctx.variantAttributes.join(', ')}\n` : ''}${ctx.measurementFields ? `- Measurement fields: ${ctx.measurementFields.join(', ')}\n` : ''}
CONVERSATION CONTEXT (authoritative; do not contradict it)
${JSON.stringify(contextSnapshot, null, 2)}

RECENT CONVERSATION
${history.length ? JSON.stringify(history, null, 2) : '[]'}

CUSTOMER MESSAGE (original, preserve it exactly)
${JSON.stringify(originalMessage)}

INTERPRETATION RULES
1. Short replies must be interpreted using the context above:
   - "prices", "how much", "What is the price?" -> price_enquiry (membership_enquiry for gym)
   - "Yes", "haan", "ok" -> confirm_order only when awaiting confirmation
   - "No", "nahi", "cancel" -> cancel_order
   - "That one", "the quarterly one", "option 2" -> select_option
   - "In blue", "Medium", "Two", "Tomorrow" -> update the pending item/request
   - "Add two more", "remove the milk", "make rice 5 kg" -> create_order with cartOperations
   - "Repeat the previous message" -> repeat_response
   - "I changed my mind" -> cancel_order
2. Merge the new information with the existing entities. NEVER erase a detail that was already collected. If the customer corrects a value, update it.
3. Extract every supported detail the customer actually stated in one message. Do not guess.
4. Distinguish explicit information (customer said it) from inferred information (derived from a plan duration, for example). Never invent customer details.
5. NEVER invent product IDs, prices, stock, availability, trainer availability or order IDs.
6. Detect business switches only when the customer explicitly asks to switch ("switch to kirana") or sends only a business name.
7. Preserve the customer's language. Detect en, hi, hinglish or mr.
8. If the message is unrelated or malformed, use intent "unknown" and a low confidence.
9. Only set requiresConfirmation=true when the request is complete enough to summarise for confirmation.

OUTPUT: return ONLY one JSON object with this shape. Use null/false/[] when unknown; never omit keys.
{
  "schemaVersion": 2,
  "businessType": "${businessType}",
  "intent": "create_order|price_enquiry|stock_enquiry|product_search|membership_enquiry|membership_registration|confirm_order|cancel_order|provide_name|provide_measurement|provide_schedule|select_option|repeat_response|greeting|human_handoff|switch_business|unknown",
  "confidence": 0.0,
  "language": "en|hi|hinglish|mr",
  "entities": {
    "customerName": null,
    "customerPhone": null,
    "items": [
      { "productQuery": "rice", "quantity": 2, "unit": "kg", "size": null, "colour": null, "customTailoring": false }
    ],
    "cartOperations": [
      { "type": "add_quantity|set_quantity|remove|set_attribute", "productQuery": null, "quantity": null, "unit": null, "size": null, "colour": null }
    ],
    "membershipDuration": null,
    "membershipPlan": null,
    "preferredStartDate": null,
    "preferredWorkoutTiming": null,
    "wantsPersonalTrainer": false,
    "wantsTrial": false,
    "deliveryDate": null,
    "fulfilmentMethod": null,
    "size": null,
    "colour": null,
    "measurements": { "chestBust": null, "waist": null, "hips": null, "shoulder": null, "unit": "inches", "customTailoring": false }
  },
  "providedInformation": [],
  "missingInformation": [],
  "conversationStage": "enquiry|collecting_details|awaiting_confirmation|confirmed|cancelled|idle",
  "requiresConfirmation": false,
  "responseStrategy": "short_snake_case_description"
}`;

return [{
  json: {
    ...msg,
    systemPrompt,
    effectiveText: originalMessage,
    originalMessage,
    conversationContext: contextSnapshot,
    businessContext: ctx
  }
}];
