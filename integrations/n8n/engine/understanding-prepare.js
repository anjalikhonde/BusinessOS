/*
  BUSINESSOS — Conversation understanding: Gemini request + deterministic mock
  (workflow 04, node "Prepare Gemini Call")

  Live mode uses the existing Gemini HTTP integration with a structured JSON
  response MIME type. Without a key, or with MOCK_MODE=true, the deterministic
  mock below produces the same schema. The mock is context-aware: it reads the
  persisted entities/cart/history so short replies such as "prices", "two",
  "in blue", "yes" or "add two more" are interpreted correctly.
*/

const data = $json || {};

function readEnv(name) {
  try { if (typeof $env !== 'undefined' && $env[name]) return String($env[name]); } catch (e) {}
  return '';
}

const mockMode = (readEnv('MOCK_MODE') || 'true').toLowerCase() !== 'false';
const apiKey = readEnv('GEMINI_API_KEY');
const model = readEnv('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
const text = String(data.effectiveText || data.text || '').trim();
const lower = text.toLowerCase();
const businessType = data.businessType || 'kirana';
const convState = String(data.conversationState || 'IDLE');
const previousEntities = data.entities || {};
const previousItems = Array.isArray(data.extractedItems)
  ? data.extractedItems
  : (Array.isArray(previousEntities.items) ? previousEntities.items : []);
const awaitingConfirmation = Boolean(
  data.awaitingConfirmation ||
  convState === 'AWAITING_CONFIRMATION' ||
  data.pendingConfirmation
);

const SLUG_ALIASES = {
  dukaan: 'kirana', grocery: 'kirana', kiranaos: 'kirana',
  stationeryos: 'stationery',
  clothingos: 'clothing',
  gymos: 'gym', fitness: 'gym'
};
const BUSINESS_SLUGS = ['kirana', 'stationery', 'clothing', 'gym'];

const NUMBER_WORDS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, 'twenty five': 25,
  'twenty-five': 25, thirty: 30, forty: 40, fifty: 50
};

const UNIT_ALIASES = {
  kg: 'kg', kgs: 'kg', kilogram: 'kg', kilograms: 'kg',
  g: 'g', gram: 'g', grams: 'g',
  litre: 'litre', liter: 'litre', litres: 'litre', liters: 'litre', l: 'litre',
  ml: 'ml', millilitre: 'ml', milliliter: 'ml',
  piece: 'piece', pieces: 'piece', pc: 'piece', pcs: 'piece',
  packet: 'packet', packets: 'packet', pkt: 'packet', pkts: 'packet',
  pack: 'pack', packs: 'pack',
  box: 'box', boxes: 'box',
  ream: 'ream', reams: 'ream',
  set: 'set', sets: 'set',
  dozen: 'dozen', dozens: 'dozen',
  bottle: 'bottle', bottles: 'bottle',
  month: 'month', months: 'month',
  year: 'year', years: 'year',
  day: 'day', days: 'day',
  week: 'week', weeks: 'week'
};

const COLOURS = ['black', 'white', 'blue', 'red', 'green', 'grey', 'gray', 'navy', 'pink', 'maroon', 'beige', 'olive', 'teal', 'purple', 'yellow', 'brown', 'mustard', 'peach', 'burgundy', 'light blue', 'dark blue', 'floral blue'];
const COLOUR_RE = new RegExp('\\b(' + COLOURS.map(c => c.replace(/\s+/g, '\\s+')).join('|') + ')\\b', 'i');
const UNIT_RE = /\b(kg|kgs|kilograms?|grams?|g|litres?|liters?|l|ml|millilitres?|milliliters?|pieces?|pcs?|packets?|pkts?|packs?|boxes?|reams?|sets?|dozens?|bottles?)\b/i;
const QTY_WORD_LIST = Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).join('|');
const QTY_RE = new RegExp('\\b(\\d+(?:\\.\\d+)?|' + QTY_WORD_LIST + ')\\s*(' + 'kg|kgs|kilograms?|grams?|g|litres?|liters?|l|ml|millilitres?|milliliters?|pieces?|pcs?|packets?|pkts?|packs?|boxes?|reams?|sets?|dozens?|bottles?' + ')?\\b', 'i');

function toNumber(token) {
  if (token == null) return null;
  const cleaned = String(token).trim().toLowerCase();
  if (NUMBER_WORDS[cleaned] != null) return NUMBER_WORDS[cleaned];
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function normaliseUnit(unit) {
  if (!unit) return null;
  return UNIT_ALIASES[String(unit).toLowerCase()] || String(unit).toLowerCase();
}

function normaliseColour(colour) {
  if (!colour) return null;
  return String(colour).toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).replace(/\s+/g, ' ');
}

function detectLanguage(t) {
  if (/[\u0900-\u097F]/.test(t)) {
    // Devanagari is shared by Hindi and Marathi. Prefer the Marathi markers.
    if (/\b(किंमत|किंमती|आहे|काय|मला|तुम्ही|हवे|हवा|सांगा|करा|नाही)\b/.test(t)) return 'mr';
    return 'hi';
  }
  if (/\b(kitne|kitna|chahiye|mujhe|hai|kya|nahi|haan|theek|karo|karna|dena|bhaiya|bhai|paisa|paise|aur|thoda)\b/i.test(t)) return 'hinglish';
  if (/\b(kiti|kay|pahije|aahe|nahi|ho|kara|mala|tumhi)\b/i.test(t)) return 'mr';
  return 'en';
}

function detectSize(segment, t) {
  if (businessType !== 'clothing') return null;
  const word = t.match(/\b(extra\s+small|extra\s+large|small|medium|large|xs|s|m|l|xl|xxl)\b/i);
  if (word) {
    const normalised = word[1].toLowerCase().replace(/\s+/g, ' ');
    const map = {
      'extra small': 'XS', xs: 'XS', small: 'S', s: 'S', medium: 'M', m: 'M',
      large: 'L', l: 'L', 'extra large': 'XL', xl: 'XL', xxl: 'XXL'
    };
    return map[normalised] || word[1].toUpperCase();
  }
  const numeric = t.match(/\bsize\s*[:\-]?\s*(\d{2})\b/i);
  return numeric ? numeric[1] : null;
}

function cleanProductQuery(segment, qtyMatch) {
  let q = String(segment || '');
  if (qtyMatch) q = q.replace(qtyMatch[0], ' ');
  q = q
    .replace(/\b(?:i\s+(?:want|need|would\s+like|'d\s+like)|i'd\s+like|please|can\s+i\s+(?:get|have)|give\s+me|order|buy|get|mujhe|chahiye|add|need|want)\b/ig, ' ')
    .replace(/\b(?:size|colour|color)\b/ig, ' ')
    .replace(/\b(?:of|the|a|an|some|more|extra|another|packets?|packs?|pieces?|units?|in)\b/ig, ' ')
    .replace(COLOUR_RE, ' ')
    .replace(/\b(extra\s+small|extra\s+large|small|medium|large|xs|s|m|l|xl|xxl)\b/ig, ' ')
    .replace(/\b(?:is|are|do|you|have|available|stock|price|cost|rate|how|much|what|for|everything|total|will|be)\b/ig, ' ')
    .replace(/[.,!?;:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return q || null;
}

const MEASUREMENT_PHRASE_RE = /\b(?:chest|bust|waist|hips?|shoulder)\b\s*(?:is|:|-)?\s*\d+(?:\.\d+)?\s*(?:inches?|inch|in|cm|centimet(?:er|re)s?)?/ig;

function extractItem(segment, t) {
  // Measurement phrases contain numbers that must not become item quantities.
  const cleanedSegment = String(segment || '').replace(MEASUREMENT_PHRASE_RE, ' ');
  const qtyMatch = cleanedSegment.match(QTY_RE);
  const quantity = qtyMatch ? toNumber(qtyMatch[1]) : null;
  const unit = qtyMatch ? normaliseUnit(qtyMatch[2]) : null;
  const colourMatch = segment.match(COLOUR_RE);
  const size = detectSize(segment, t);
  const productQuery = cleanProductQuery(cleanedSegment, qtyMatch);
  const customTailoring = /\b(custom|tailor(?:ed|ing)?|stitched|made\s+to\s+measure|alter(?:ed|ation)?)\b/i.test(segment);
  return {
    productQuery,
    quantity: quantity == null ? null : quantity,
    // A unitless "1 soap" is still one piece. This matches how shopkeepers talk.
    unit: unit || 'piece',
    size,
    colour: colourMatch ? normaliseColour(colourMatch[1]) : null,
    customTailoring
  };
}

function extractItems(t) {
  // Body measurements are not product quantities. Remove them before looking
  // for a number that belongs to an item.
  const itemText = String(t || '').replace(MEASUREMENT_PHRASE_RE, ' ');
  const segments = itemText
    .split(/\s+and\s+|,|;|\s+\+\s+|\s+&\s+/i)
    .map(s => s.trim())
    .filter(Boolean);
  const items = [];
  for (const segment of segments) {
    const item = extractItem(segment, t);
    if (item.productQuery || item.quantity != null || item.size || item.colour) {
      items.push(item);
    }
  }
  // A single attribute-only reply ("Medium", "In blue", "Two") is a follow-up
  // to the pending item, not a new product.
  if (items.length === 0) {
    const qtyMatch = itemText.match(QTY_RE);
    const colourMatch = itemText.match(COLOUR_RE);
    const size = detectSize(itemText, itemText);
    if (qtyMatch || colourMatch || size) {
      items.push({
        productQuery: null,
        quantity: qtyMatch ? toNumber(qtyMatch[1]) : null,
        unit: qtyMatch ? normaliseUnit(qtyMatch[2]) : 'piece',
        size,
        colour: colourMatch ? normaliseColour(colourMatch[1]) : null,
        customTailoring: false
      });
    }
  }
  return items;
}

function extractMeasurements(t, existing) {
  const measurements = { ...(existing || {}) };
  const fields = [
    { key: 'chestBust', re: /\b(?:chest|bust)\b\s*(?:is|:|-)?\s*(\d+(?:\.\d+)?)\s*(inches?|inch|in|cm|centimet(?:er|re)s?)?/i },
    { key: 'waist', re: /\bwaist\b\s*(?:is|:|-)?\s*(\d+(?:\.\d+)?)\s*(inches?|inch|in|cm|centimet(?:er|re)s?)?/i },
    { key: 'hips', re: /\b(?:hips|hip)\b\s*(?:is|:|-)?\s*(\d+(?:\.\d+)?)\s*(inches?|inch|in|cm|centimet(?:er|re)s?)?/i },
    { key: 'shoulder', re: /\bshoulder\b\s*(?:is|:|-)?\s*(\d+(?:\.\d+)?)\s*(inches?|inch|in|cm|centimet(?:er|re)s?)?/i }
  ];
  let found = false;
  for (const field of fields) {
    const match = t.match(field.re);
    if (match) {
      found = true;
      measurements[field.key] = parseFloat(match[1]);
      if (match[2]) {
        const unit = match[2].toLowerCase();
        measurements.unit = unit.startsWith('cm') || unit.startsWith('centimet') ? 'cm' : 'inches';
      } else if (!measurements.unit) {
        measurements.unit = 'inches';
      }
    }
  }
  const custom = /\b(custom|tailor(?:ed|ing)?|stitched|made\s+to\s+measure)\b/i.test(t);
  if (custom) measurements.customTailoring = true;
  if (measurements.customTailoring == null) measurements.customTailoring = false;
  if (!found && !custom) return null;
  return measurements;
}

function extractName(t) {
  const match = t.match(/\b(?:my\s+name\s+is|name\s+is|i\s+am|i'm|this\s+is|mera\s+naam)\s+([A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*){0,2})/i);
  if (!match) return null;
  const candidate = match[1].trim().replace(/[.'-]+$/, '');
  if (/^(looking|interested|here|not|a|an|the|from|in|for|ready|planning|thinking|just|also)$/i.test(candidate)) return null;
  return candidate;
}

function extractSchedule(t) {
  const day = t.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|next\s+week|this\s+weekend)\b/i);
  const timing = t.match(/\b(early\s+morning|morning|afternoon|evening|night|\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i);
  return {
    startDate: day ? day[1].replace(/\s+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : null,
    timing: timing ? timing[1].replace(/\s+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : null
  };
}

function detectGymPlan(t) {
  if (/\b(daily|day\s+pass|one\s+day|single\s+day)\b/i.test(t)) {
    return { plan: 'Daily Pass', duration: '1 day', months: 0 };
  }
  if (/\b(quarterly|quarter|3\s*[- ]?\s*months?|three\s+months?|90\s+days?)\b/i.test(t)) {
    return { plan: 'Quarterly Plan', duration: '3 months', months: 3 };
  }
  if (/\b(half\s*[- ]?\s*yearly|half\s*[- ]?\s*year|6\s*[- ]?\s*months?|six\s+months?|180\s+days?)\b/i.test(t)) {
    return { plan: 'Half-Yearly Plan', duration: '6 months', months: 6 };
  }
  if (/\b(annual|yearly|year\s+plan|1\s*[- ]?\s*year|one\s+year|12\s*[- ]?\s*months?|365\s+days?)\b/i.test(t)) {
    return { plan: 'Annual Plan', duration: '1 year', months: 12 };
  }
  if (/\b(monthly|month\s+plan|1\s*[- ]?\s*month|one\s+month|30\s+days?)\b/i.test(t)) {
    return { plan: 'Monthly Plan', duration: '1 month', months: 1 };
  }
  return null;
}

function detectCartOperation(t) {
  const qtyMatch = t.match(QTY_RE);
  const quantity = qtyMatch ? toNumber(qtyMatch[1]) : null;
  const unit = qtyMatch ? normaliseUnit(qtyMatch[2]) : null;

  if (/\b(remove|delete|drop|hatao|mat\s+chahiye|nikal)\b/i.test(t)) {
    const product = cleanProductQuery(t.replace(/\b(remove|delete|drop|hatao|mat\s+chahiye|nikal|please)\b/ig, ' '), null);
    return { type: 'remove', productQuery: product, quantity: null, unit: null, size: null, colour: null };
  }

  const addMore = /\b(add|increase|aur|extra|another|more)\b/i.test(t) && /\b(more|extra|another|aur)\b/i.test(t);
  if (addMore && quantity != null) {
    const product = cleanProductQuery(t.replace(/\b(add|increase|aur|extra|another|more)\b/ig, ' '), qtyMatch);
    return { type: 'add_quantity', productQuery: product, quantity, unit, size: null, colour: null };
  }

  const setQuantity = /\b(actually|make|change|update|set|reduce)\b/i.test(t) && quantity != null;
  if (setQuantity) {
    const product = cleanProductQuery(t.replace(/\b(actually|make|it|change|update|set|reduce|to)\b/ig, ' '), qtyMatch);
    return { type: 'set_quantity', productQuery: product, quantity, unit, size: null, colour: null };
  }

  return null;
}

function detectBusinessSwitch(t) {
  const switchMatch = t.match(/^(?:switch|change|move)\s+(?:me\s+)?(?:to|over\s+to)?\s+([a-z]+)\b/i);
  if (switchMatch) {
    const slug = SLUG_ALIASES[switchMatch[1].toLowerCase()] || switchMatch[1].toLowerCase();
    if (BUSINESS_SLUGS.includes(slug)) return slug;
  }
  const words = t.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    const slug = SLUG_ALIASES[words[0]] || words[0];
    if (BUSINESS_SLUGS.includes(slug) && slug !== businessType) return slug;
  }
  return null;
}

const AFFIRMATIVE_RE = /^(yes|y|yeah|yep|sure|ok|okay|confirm|haan|han|ha|bilkul|theek\s+hai|thik\s+hai|correct|go\s+ahead|proceed)\b/i;
const NEGATIVE_RE = /^(no|n|nope|nah|cancel|don't|dont|nahi|nhi|mat\s+karo|cancel\s+karo|not\s+now|change\s+my\s+mind)\b/i;
const CANCEL_RE = /\b(i\s+changed\s+my\s+mind|changed\s+my\s+mind|never\s+mind|forget\s+it|cancel\s+(?:the\s+)?(?:order|membership|request)?|rehne\s+do|mat\s+karo)\b/i;
const REPEAT_RE = /\b(repeat|say\s+that\s+again|again\s+please|phir\s+se|dobara)\b/i;
const PRICE_RE = /\b(price|prices|cost|rate|how\s+much|total|kitne|kitna|kitni|paise|amount|bill)\b|कीमत|किंमत|किंमती|दाम|कितने|किती/i;
const STOCK_RE = /\b(stock|available|availability|do\s+you\s+have|milta|mil\s+jayega|in\s+stock)\b/i;
const GREETING_RE = /^(hi|hello|hey|namaste|start|good\s+morning|good\s+evening|hii+|helo)\b/i;
const TRIAL_RE = /\b(trial|demo|free\s+session|guest\s+pass)\b/i;
const TRAINER_RE = /\b(personal\s+trainer|trainer|pt\b|coach)\b/i;

let intent = 'unknown';
let confidence = 0.4;
let responseStrategy = 'graceful_fallback';
let businessSwitch = null;
let items = [];
let cartOperation = null;
let measurements = null;
let schedule = null;
let gymPlan = null;

const colourMatch = text.match(COLOUR_RE);
const size = detectSize(text, text);

const switched = detectBusinessSwitch(text);
if (switched) {
  businessSwitch = switched;
  intent = 'switch_business';
  confidence = 0.95;
  responseStrategy = 'switch_business';
} else if (awaitingConfirmation && AFFIRMATIVE_RE.test(text)) {
  intent = 'confirm_order';
  confidence = 0.98;
  responseStrategy = 'confirm';
} else if (awaitingConfirmation && NEGATIVE_RE.test(text)) {
  intent = 'cancel_order';
  confidence = 0.98;
  responseStrategy = 'cancel';
} else if (CANCEL_RE.test(text)) {
  intent = 'cancel_order';
  confidence = 0.88;
  responseStrategy = 'cancel';
} else if (REPEAT_RE.test(text)) {
  intent = 'repeat_response';
  confidence = 0.95;
  responseStrategy = 'repeat_last';
} else {
  measurements = extractMeasurements(text, previousEntities.measurements);
  const name = extractName(text);
  schedule = extractSchedule(text);
  items = extractItems(text);
  cartOperation = detectCartOperation(text);

  // A cart operation already names the product it changes. Do not also merge
  // the same phrase as a brand-new line item ("make rice 5 kg", "add two more rice").
  if (cartOperation) {
    const opQuery = String(cartOperation.productQuery || '').toLowerCase().trim();
    items = items.filter((item) => {
      const q = String(item.productQuery || '').toLowerCase().trim();
      if (!q) return false;
      if (!opQuery) return true;
      return !(q.includes(opQuery) || opQuery.includes(q));
    });
  }

  if (businessType === 'gym') {
    gymPlan = detectGymPlan(text);
    const wantsTrial = TRIAL_RE.test(text);
    const wantsTrainer = TRAINER_RE.test(text);
    const registration = /\b(join|register|sign\s*up|enrol|enroll|i\s+want|i\s+need|start|membership)\b/i.test(text);
    if (name || measurements) {
      intent = 'provide_name';
      confidence = 0.9;
      responseStrategy = 'collect_membership_details';
    } else if (schedule.startDate || schedule.timing) {
      intent = 'provide_schedule';
      confidence = 0.9;
      responseStrategy = 'collect_membership_details';
    } else if (wantsTrainer || wantsTrial) {
      intent = 'membership_enquiry';
      confidence = 0.9;
      responseStrategy = wantsTrial ? 'trial_enquiry' : 'personal_training_enquiry';
    } else if (gymPlan || PRICE_RE.test(text) || /\b(membership|membership\s+plans?|plans?|fees?|charges?)\b/i.test(text) || /सदस्यता|मेंबरशिप|सदस्यत्व/i.test(text) || registration) {
      intent = (registration && gymPlan) ? 'membership_registration' : 'membership_enquiry';
      confidence = 0.92;
      responseStrategy = gymPlan ? 'plan_answer' : 'membership_answer';
    } else if (GREETING_RE.test(text)) {
      intent = 'greeting';
      confidence = 0.95;
      responseStrategy = 'greeting';
    }
  } else {
    if (intent === 'unknown' && measurements) {
      intent = 'provide_measurement';
      confidence = 0.9;
      responseStrategy = 'collect_measurements';
    } else if (intent === 'unknown' && name && businessType === 'gym') {
      intent = 'provide_name';
      confidence = 0.9;
      responseStrategy = 'collect_membership_details';
    } else if (intent === 'unknown' && (schedule.startDate || schedule.timing) && businessType === 'gym') {
      intent = 'provide_schedule';
      confidence = 0.9;
      responseStrategy = 'collect_membership_details';
    }

    if (intent === 'unknown' && cartOperation) {
      intent = 'create_order';
      confidence = 0.9;
      responseStrategy = 'cart_update';
    } else if (intent === 'unknown' && PRICE_RE.test(text)) {
      intent = 'price_enquiry';
      confidence = 0.9;
      responseStrategy = 'price_answer';
    } else if (intent === 'unknown' && STOCK_RE.test(text)) {
      intent = 'stock_enquiry';
      confidence = 0.85;
      responseStrategy = 'stock_answer';
    } else if (intent === 'unknown' && items.length > 0) {
      intent = /\b(do\s+you\s+have|available|stock)\b/i.test(text) ? 'stock_enquiry' : 'create_order';
      confidence = 0.9;
      responseStrategy = 'order_details';
    } else if (intent === 'unknown' && /\b(that\s+one|this\s+one|first\s+one|second\s+one|option\s+\d+|number\s+\d+)\b/i.test(text)) {
      intent = 'select_option';
      confidence = 0.85;
      responseStrategy = 'select_option';
    } else if (intent === 'unknown' && (schedule.startDate || schedule.timing)) {
      intent = 'create_order';
      confidence = 0.8;
      responseStrategy = 'delivery_update';
    } else if (intent === 'unknown' && GREETING_RE.test(text)) {
      intent = 'greeting';
      confidence = 0.95;
      responseStrategy = 'greeting';
    } else if (intent === 'unknown' && /\b(human|agent|person|talk\s+to|representative)\b/i.test(text)) {
      intent = 'human_handoff';
      confidence = 0.9;
      responseStrategy = 'human_handoff';
    }
  }
}

const entities = {
  customerName: extractName(text),
  customerPhone: (text.match(/\b(?:\+?91[\s-]?)?[6-9]\d{9}\b/) || [null])[0],
  items,
  cartOperations: cartOperation ? [cartOperation] : [],
  membershipDuration: gymPlan ? gymPlan.duration : (previousEntities.membershipDuration || null),
  membershipPlan: gymPlan ? gymPlan.plan : (previousEntities.membershipPlan || null),
  preferredStartDate: schedule && schedule.startDate ? schedule.startDate : (previousEntities.preferredStartDate || null),
  preferredWorkoutTiming: schedule && schedule.timing ? schedule.timing : (previousEntities.preferredWorkoutTiming || null),
  wantsPersonalTrainer: TRAINER_RE.test(text) ? true : Boolean(previousEntities.wantsPersonalTrainer),
  wantsTrial: TRIAL_RE.test(text) ? true : Boolean(previousEntities.wantsTrial),
  deliveryDate: schedule && schedule.startDate ? schedule.startDate : (previousEntities.deliveryDate || null),
  fulfilmentMethod: /\b(deliver|delivery|home\s+delivery)\b/i.test(text) ? 'delivery' : (previousEntities.fulfilmentMethod || null),
  size,
  colour: colourMatch ? normaliseColour(colourMatch[1]) : null,
  measurements: measurements || previousEntities.measurements || { customTailoring: false }
};

const providedInformation = [];
if (entities.customerName) providedInformation.push('customerName');
if (entities.customerPhone) providedInformation.push('customerPhone');
if (items.some(i => i.productQuery)) providedInformation.push('products');
if (items.some(i => i.quantity != null)) providedInformation.push('quantity');
if (items.some(i => i.size)) providedInformation.push('size');
if (items.some(i => i.colour)) providedInformation.push('colour');
if (entities.membershipPlan) providedInformation.push('membershipPlan');
if (entities.membershipDuration) providedInformation.push('membershipDuration');
if (entities.preferredStartDate) providedInformation.push('preferredStartDate');
if (entities.preferredWorkoutTiming) providedInformation.push('preferredWorkoutTiming');
if (entities.wantsPersonalTrainer) providedInformation.push('wantsPersonalTrainer');
if (entities.wantsTrial) providedInformation.push('wantsTrial');
if (entities.measurements && Object.keys(entities.measurements).some(k => k !== 'unit' && k !== 'customTailoring' && entities.measurements[k] != null)) providedInformation.push('measurements');

const mockResult = {
  schemaVersion: 2,
  businessType: businessSwitch || businessType,
  businessSwitch,
  intent,
  confidence,
  language: detectLanguage(text),
  entities,
  items,
  providedInformation,
  inferredInformation: gymPlan ? ['membershipPlan'] : [],
  missingInformation: [],
  conversationStage: intent === 'confirm_order' ? 'confirmed'
    : intent === 'cancel_order' ? 'cancelled'
    : (intent === 'create_order' || intent === 'membership_registration' || intent === 'provide_measurement') ? 'collecting_details'
    : 'enquiry',
  requiresConfirmation: false,
  responseStrategy,
  originalMessage: data.originalMessage || text
};

const useLive = !mockMode && Boolean(apiKey);
const responseSchema = {
  type: 'object',
  properties: {
    schemaVersion: { type: 'number' },
    businessType: { type: 'string' },
    intent: { type: 'string' },
    confidence: { type: 'number' },
    language: { type: 'string' },
    entities: { type: 'object' },
    providedInformation: { type: 'array', items: { type: 'string' } },
    missingInformation: { type: 'array', items: { type: 'string' } },
    conversationStage: { type: 'string' },
    requiresConfirmation: { type: 'boolean' },
    responseStrategy: { type: 'string' }
  },
  required: ['intent', 'businessType', 'confidence', 'entities']
};

return [{
  json: {
    ...data,
    useLive,
    url: useLive ? 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + apiKey : '',
    body: useLive ? {
      contents: [{
        role: 'user',
        parts: [{
          text: data.systemPrompt +
            '\n\nCONVERSATION CONTEXT:\n' + JSON.stringify(data.conversationContext || {}, null, 2) +
            '\n\nCUSTOMER MESSAGE:\n' + JSON.stringify(data.originalMessage || text) +
            '\n\nRespond with ONLY the JSON object.'
        }]
      }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
        responseSchema
      }
    } : null,
    mockResult
  }
}];
