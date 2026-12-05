/*
  BUSINESSOS — Conversation understanding: parse, validate, merge
  (workflow 04, node "Parse & Validate Gemini Response")

  Responsibilities:
  - tolerate malformed/partial model output (fallback to the deterministic result)
  - validate the intent/confidence/business identity
  - merge new entities and cart operations into the persisted state without
    erasing previously provided information
  - compute missing slots, conversation stage and confirmation requirement
  - keep explicit information separate from inferred information
  - never let the model invent prices, products, stock or customer details
*/

const msg = $json || {};
const rawResponse = String(msg.text || '');
const customerText = String(msg.originalMessage || msg.effectiveText || '');
const activeBusinessType = msg.businessType || 'kirana';
let parsed = null;
let parseError = null;

function parseJson(value) {
  if (value && typeof value === 'object') return value;
  const text = String(value || '').trim();
  if (!text) return null;
  try {
    const match = text.replace(/```json/gi, '').replace(/```/g, '').match(/\{[\s\S]*\}/);
    return match ? JSON.parse(match[0]) : null;
  } catch (e) {
    parseError = e.message;
    return null;
  }
}

parsed = parseJson(rawResponse);

if (!parsed || !parsed.intent || !parsed.entities) {
  if (msg.mockResult && typeof msg.mockResult === 'object') {
    parsed = msg.mockResult;
  } else {
    parsed = {
      schemaVersion: 2,
      businessType: activeBusinessType,
      intent: 'unknown',
      confidence: 0,
      entities: {},
      providedInformation: [],
      missingInformation: ['parse_error'],
      conversationStage: 'idle',
      requiresConfirmation: false,
      responseStrategy: 'graceful_fallback'
    };
  }
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function union(a, b) {
  const out = [];
  for (const value of [...asArray(a), ...asArray(b)]) {
    if (value != null && value !== '' && !out.includes(value)) out.push(value);
  }
  return out;
}

function clone(value) {
  try { return JSON.parse(JSON.stringify(value)); } catch (e) { return value; }
}

function normaliseProduct(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(the|a|an|some|please|packets?|packs?|pieces?|kgs?|grams?|litres?|liters?)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sameProduct(a, b) {
  const left = normaliseProduct(a);
  const right = normaliseProduct(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const leftWords = left.split(' ').filter(w => w.length > 2);
  const rightWords = right.split(' ').filter(w => w.length > 2);
  return leftWords.some(w => rightWords.includes(w)) || left.includes(right) || right.includes(left);
}

function findItemIndex(items, query) {
  if (!items.length) return -1;
  if (!query) return items.length - 1;
  const index = items.findIndex(item => sameProduct(item.productQuery || item.product || item.name, query));
  return index >= 0 ? index : -1;
}

const existingEntities = { ...(msg.entities || {}) };
const existingItems = clone(asArray(msg.extractedItems).length
  ? msg.extractedItems
  : asArray(existingEntities.items));

const incomingEntities = { ...(parsed.entities && typeof parsed.entities === 'object' ? parsed.entities : {}) };

// Live models occasionally return an empty entities object or omit a slot the
// customer clearly stated. The deterministic result is computed on every call
// (including live), so it is used only to fill gaps. A live value always wins.
const deterministic = (msg.mockResult && typeof msg.mockResult === 'object') ? msg.mockResult : null;
const deterministicEntities = deterministic && deterministic.entities && typeof deterministic.entities === 'object'
  ? deterministic.entities
  : {};
const backfilledFields = [];

function hasValue(value) {
  if (value == null || value === '') return false;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function fillEntity(target, field, fallback) {
  if (!hasValue(target[field]) && hasValue(fallback)) {
    target[field] = fallback;
    backfilledFields.push(field);
  }
}

if (deterministic && msg.mock !== true) {
  for (const field of ['customerName', 'customerPhone', 'membershipDuration', 'membershipPlan', 'preferredStartDate', 'preferredWorkoutTiming', 'deliveryDate', 'fulfilmentMethod', 'size', 'colour']) {
    fillEntity(incomingEntities, field, deterministicEntities[field]);
  }
  if (incomingEntities.wantsPersonalTrainer !== true && deterministicEntities.wantsPersonalTrainer === true) {
    incomingEntities.wantsPersonalTrainer = true;
    backfilledFields.push('wantsPersonalTrainer');
  }
  if (incomingEntities.wantsTrial !== true && deterministicEntities.wantsTrial === true) {
    incomingEntities.wantsTrial = true;
    backfilledFields.push('wantsTrial');
  }
  const liveMeasurements = { ...(incomingEntities.measurements || {}) };
  const fallbackMeasurements = deterministicEntities.measurements || {};
  for (const field of ['chestBust', 'waist', 'hips', 'shoulder']) {
    if (liveMeasurements[field] == null && fallbackMeasurements[field] != null) {
      liveMeasurements[field] = fallbackMeasurements[field];
      backfilledFields.push(`measurements.${field}`);
    }
  }
  if (!liveMeasurements.unit && fallbackMeasurements.unit) liveMeasurements.unit = fallbackMeasurements.unit;
  if (liveMeasurements.customTailoring !== true && fallbackMeasurements.customTailoring === true) {
    liveMeasurements.customTailoring = true;
  }
  incomingEntities.measurements = liveMeasurements;
}

let incomingItems = clone(asArray(incomingEntities.items).length ? incomingEntities.items : asArray(parsed.items));
let operations = asArray(incomingEntities.cartOperations).length
  ? incomingEntities.cartOperations
  : asArray(parsed.cartOperations);

// Items and cart operations only apply to product businesses. Gym uses
// membership slots, so its deterministic text is never treated as a cart.
if (deterministic && msg.mock !== true && activeBusinessType !== 'gym') {
  if (incomingItems.length === 0) {
    const fallbackItems = asArray(deterministicEntities.items).length
      ? deterministicEntities.items
      : asArray(deterministic.items);
    if (fallbackItems.length) {
      incomingItems = clone(fallbackItems);
      backfilledFields.push('items');
    }
  }
  if (operations.length === 0) {
    const fallbackOperations = asArray(deterministicEntities.cartOperations);
    if (fallbackOperations.length) {
      operations = clone(fallbackOperations);
      backfilledFields.push('cartOperations');
    }
  }
}

let mergedItems = clone(existingItems);

function applyItemFields(target, source) {
  if (!target || !source) return target;
  const fields = ['productQuery', 'quantity', 'unit', 'size', 'colour', 'customTailoring'];
  for (const field of fields) {
    if (source[field] !== undefined && source[field] !== null && source[field] !== '') {
      if (field === 'quantity') {
        const n = Number(source[field]);
        if (Number.isFinite(n) && n > 0) target[field] = n;
      } else if (field === 'customTailoring') {
        target[field] = Boolean(source[field]) || Boolean(target[field]);
      } else {
        target[field] = source[field];
      }
    }
  }
  return target;
}

for (const operation of operations) {
  if (!operation || typeof operation !== 'object') continue;
  const type = String(operation.type || '').toLowerCase();
  const query = operation.productQuery || operation.product || null;
  let index = findItemIndex(mergedItems, query);

  if (type === 'remove') {
    if (index >= 0) mergedItems.splice(index, 1);
    else if (!query && mergedItems.length) mergedItems.pop();
    continue;
  }

  if (type === 'add_quantity') {
    if (index >= 0) {
      const amount = Number(operation.quantity);
      if (Number.isFinite(amount) && amount > 0) {
        mergedItems[index].quantity = (Number(mergedItems[index].quantity) || 0) + amount;
      }
    } else {
      mergedItems.push({
        productQuery: query,
        quantity: Number(operation.quantity) || 1,
        unit: operation.unit || null,
        size: operation.size || null,
        colour: operation.colour || null,
        customTailoring: Boolean(operation.customTailoring)
      });
    }
    continue;
  }

  if (type === 'set_quantity') {
    if (index >= 0) {
      const amount = Number(operation.quantity);
      if (Number.isFinite(amount) && amount > 0) mergedItems[index].quantity = amount;
      if (operation.unit) mergedItems[index].unit = operation.unit;
    } else {
      mergedItems.push({
        productQuery: query,
        quantity: Number(operation.quantity) || 1,
        unit: operation.unit || null,
        size: operation.size || null,
        colour: operation.colour || null
      });
    }
    continue;
  }

  if (type === 'set_attribute') {
    if (index < 0 && !query && mergedItems.length) index = mergedItems.length - 1;
    if (index >= 0) applyItemFields(mergedItems[index], operation);
  }
}

for (const incoming of incomingItems) {
  if (!incoming || typeof incoming !== 'object') continue;
  const query = incoming.productQuery || incoming.product || incoming.name || null;

  // Attribute-only follow-up ("Medium", "In blue", "Two") applies to the last item.
  if (!query && mergedItems.length) {
    applyItemFields(mergedItems[mergedItems.length - 1], incoming);
    continue;
  }

  const index = findItemIndex(mergedItems, query);
  if (index >= 0) {
    applyItemFields(mergedItems[index], incoming);
  } else {
    const item = {
      productQuery: query,
      quantity: incoming.quantity == null ? null : Number(incoming.quantity),
      unit: incoming.unit || null,
      size: incoming.size || null,
      colour: incoming.colour || null,
      customTailoring: Boolean(incoming.customTailoring)
    };
    mergedItems.push(item);
  }
}

// Merge entities without erasing earlier values.
const entities = { ...existingEntities };
const stringFields = ['customerName', 'customerPhone', 'membershipDuration', 'membershipPlan', 'preferredStartDate', 'preferredWorkoutTiming', 'deliveryDate', 'fulfilmentMethod'];
for (const field of stringFields) {
  if (incomingEntities[field] != null && incomingEntities[field] !== '') entities[field] = incomingEntities[field];
}
if (incomingEntities.wantsPersonalTrainer === true) entities.wantsPersonalTrainer = true;
if (incomingEntities.wantsTrial === true) entities.wantsTrial = true;
if (incomingEntities.size) entities.size = incomingEntities.size;
if (incomingEntities.colour) entities.colour = incomingEntities.colour;

const existingMeasurements = { ...(existingEntities.measurements || {}) };
const incomingMeasurements = { ...(incomingEntities.measurements || {}) };
const measurements = { ...existingMeasurements };
for (const field of ['chestBust', 'waist', 'hips', 'shoulder']) {
  if (incomingMeasurements[field] != null && incomingMeasurements[field] !== '') {
    const n = Number(incomingMeasurements[field]);
    if (Number.isFinite(n)) measurements[field] = n;
  }
}
if (incomingMeasurements.unit) measurements.unit = incomingMeasurements.unit;
else if (!measurements.unit) measurements.unit = 'inches';
if (incomingMeasurements.customTailoring === true) measurements.customTailoring = true;
if (measurements.customTailoring == null) measurements.customTailoring = false;

// A size/colour that arrived outside the item list still belongs to the
// pending item when one exists.
if (mergedItems.length && (incomingEntities.size || incomingEntities.colour)) {
  const last = mergedItems[mergedItems.length - 1];
  if (incomingEntities.size && !last.size) last.size = incomingEntities.size;
  if (incomingEntities.colour && !last.colour) last.colour = incomingEntities.colour;
}

entities.items = mergedItems;
entities.measurements = measurements;

let businessType = activeBusinessType;
const modelBusinessType = parsed.businessType || incomingEntities.businessType;
const businessSwitchDetected = Boolean(parsed.businessSwitch) ||
  (modelBusinessType && modelBusinessType !== activeBusinessType && /^switch|^change|^move/.test(String(parsed.intent || '')));

// Business identity is authoritative: a model cannot silently move the
// customer to another business without an explicit switch instruction.
if (businessSwitchDetected && modelBusinessType) businessType = modelBusinessType;

const validIntents = [
  'greeting', 'product_search', 'price_enquiry', 'stock_enquiry', 'create_order',
  'order_status', 'membership_enquiry', 'membership_registration', 'confirm_order',
  'cancel_order', 'provide_name', 'provide_measurement', 'provide_schedule',
  'select_option', 'repeat_response', 'human_handoff', 'switch_business', 'unknown'
];
let intent = String(parsed.intent || 'unknown');
if (!validIntents.includes(intent)) intent = 'unknown';

let confidence = Number(parsed.confidence);
if (!Number.isFinite(confidence)) confidence = 0;
confidence = Math.max(0, Math.min(1, confidence));

// If the live model could not name an intent, trust a high-confidence
// deterministic result instead of falling through to a generic reply.
if (intent === 'unknown' && deterministic && msg.mock !== true) {
  const fallbackIntent = String(deterministic.intent || 'unknown');
  const fallbackConfidence = Number(deterministic.confidence);
  if (fallbackIntent !== 'unknown' && validIntents.includes(fallbackIntent) && Number.isFinite(fallbackConfidence) && fallbackConfidence >= 0.85) {
    intent = fallbackIntent;
    confidence = Math.max(confidence, Math.min(1, fallbackConfidence));
    backfilledFields.push('intent');
  }
}

const provided = union(
  msg.providedInformation,
  parsed.providedInformation
);
if (entities.customerName) provided.push('customerName');
if (entities.customerPhone) provided.push('customerPhone');
if (mergedItems.some(i => i.productQuery)) provided.push('products');
if (mergedItems.some(i => i.quantity != null)) provided.push('quantity');
if (mergedItems.some(i => i.size)) provided.push('size');
if (mergedItems.some(i => i.colour)) provided.push('colour');
if (entities.membershipPlan) provided.push('membershipPlan');
if (entities.membershipDuration) provided.push('membershipDuration');
if (entities.preferredStartDate) provided.push('preferredStartDate');
if (entities.preferredWorkoutTiming) provided.push('preferredWorkoutTiming');
if (entities.wantsPersonalTrainer) provided.push('wantsPersonalTrainer');
if (entities.wantsTrial) provided.push('wantsTrial');
if (Object.keys(measurements).some(k => !['unit', 'customTailoring'].includes(k) && measurements[k] != null)) provided.push('measurements');

const inferred = union(msg.inferredInformation, parsed.inferredInformation);
if (businessType === 'gym' && entities.membershipDuration && entities.membershipPlan) inferred.push('membershipPlan');

const missing = [];
if (asArray(parsed.missingInformation).includes('parse_error')) missing.push('parse_error');
const itemsNeedingDetails = intent === 'create_order' || intent === 'price_enquiry' || intent === 'stock_enquiry' || intent === 'select_option';

if (businessType === 'gym') {
  if (['membership_registration', 'provide_name', 'provide_schedule', 'confirm_order'].includes(intent)) {
    if (!entities.membershipPlan && !entities.membershipDuration) missing.push('membershipPlan');
    if (!entities.customerName) missing.push('customerName');
    if (!entities.preferredStartDate) missing.push('preferredStartDate');
  }
} else if (itemsNeedingDetails) {
  if (mergedItems.length === 0) missing.push('products');
  for (const item of mergedItems) {
    if (!item.productQuery) missing.push('products');
    if (item.quantity == null) missing.push('quantity');
    if (businessType === 'clothing') {
      if (!item.size) missing.push('size');
      if (!item.colour) missing.push('colour');
      if (item.customTailoring) {
        for (const field of ['chestBust', 'waist', 'hips', 'shoulder']) {
          if (measurements[field] == null) missing.push(`measurements.${field}`);
        }
      }
    }
  }
}

const uniqueMissing = union(missing, []);

let stage = String(parsed.conversationStage || 'enquiry');
if (!['enquiry', 'collecting_details', 'awaiting_confirmation', 'confirmed', 'cancelled', 'idle'].includes(stage)) {
  stage = 'enquiry';
}
if (intent === 'confirm_order') stage = 'confirmed';
else if (intent === 'cancel_order') stage = 'cancelled';
else if (uniqueMissing.length > 0) stage = 'collecting_details';
else if (intent === 'create_order' || intent === 'membership_registration') stage = 'awaiting_confirmation';
else if (intent === 'unknown' || intent === 'greeting') stage = 'enquiry';

const requiresConfirmation = Boolean(
  (businessType !== 'gym' && intent === 'create_order' && mergedItems.length > 0 && uniqueMissing.length === 0) ||
  (businessType === 'gym' && intent === 'membership_registration' && uniqueMissing.length === 0)
);

const responseStrategy = String(parsed.responseStrategy || '');
const result = {
  ...msg,
  understandingSource: msg.mock === true ? 'mock' : 'live',
  geminiRawResponse: rawResponse,
  geminiParsed: parsed,
  parseError,
  intent,
  businessType,
  businessSwitchDetected,
  confidence,
  language: parsed.language || (deterministic && deterministic.language) || 'en',
  deterministicBackfill: backfilledFields,
  entities,
  extractedItems: mergedItems,
  measurements,
  providedInformation: provided,
  inferredInformation: inferred,
  missingInformation: uniqueMissing,
  conversationStage: stage,
  requiresConfirmation,
  responseStrategy: responseStrategy || (uniqueMissing.length ? 'collect_details' : 'answer'),
  awaitingConfirmation: Boolean(
    msg.awaitingConfirmation ||
    intent === 'confirm_order' ||
    msg.conversationState === 'AWAITING_CONFIRMATION'
  ),
  // The model response replaced msg.text in the previous node. Restore the
  // customer's original message for modules, confirmations and history.
  text: customerText,
  originalMessage: customerText,
  classifiedAt: new Date().toISOString()
};

if (msg.pendingConfirmation) result.pendingConfirmation = msg.pendingConfirmation;

return [{ json: result }];
