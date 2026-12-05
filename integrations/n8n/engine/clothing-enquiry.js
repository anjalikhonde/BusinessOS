/*
  BUSINESSOS — ClothingOS enquiry answers (workflow 08, node "Handle Search/Price/Stock Enquiry")

  Ready-made clothing answers with size/colour variants. Custom items mention
  tailoring only when the customer actually asked for it. No invented prices.
*/

const msg = $json || {};
const items = Array.isArray(msg.resolvedItems) ? msg.resolvedItems : [];
const intent = String(msg.intent || 'unknown');
const language = String(msg.language || 'en');
const name = msg.entities && msg.entities.customerName ? `${msg.entities.customerName}, ` : '';
const money = (paise) => `\u20b9${(Number(paise || 0) / 100).toFixed(2)}`;

const measureSummary = (item) => {
  const m = item.measurements || {};
  const parts = [];
  for (const [key, label] of [['chestBust', 'chest/bust'], ['waist', 'waist'], ['hips', 'hips'], ['shoulder', 'shoulder']]) {
    if (m[key] != null) parts.push(`${label} ${m[key]} ${m.unit || 'inches'}`);
  }
  return parts.length ? ` (${parts.join(', ')})` : '';
};

const prompt = {
  en: 'Tell me the garment you want, with size and colour if you know them. For custom tailoring, say "custom" and share your measurements.',
  hi: 'कौन सा कपड़ा चाहिए? साइज़ और रंग बता दीजिए। कस्टम सिलाई के लिए "custom" लिखकर अपने माप बताइए।',
  hinglish: 'Kaunsa garment chahiye? Size aur colour bata dijiye. Custom tailoring ke liye "custom" likhkar measurements bata dijiye.',
  mr: 'कोणते कपडे हवे? साइज आणि रंग सांगा. कस्टम टेलरिंगसाठी "custom" लिहून माप सांगा.'
};

let responseText = '';
let conversationState = items.length ? 'CART_ACTIVE' : 'IDLE';

if (intent === 'price_enquiry' && items.length > 0) {
  if (items.length === 1) {
    const item = items[0];
    responseText = `${name}${item.productName} (${item.brand}) in ${item.size}/${item.colour} is ${money(item.unitPricePaise)} per ${item.unit}.`;
  } else {
    const lines = items.map((item, i) => `${i + 1}. ${item.productName} (${item.size}/${item.colour}) — ${item.requestedQuantity} ${item.requestedUnit} × ${money(item.unitPricePaise)} = ${money(item.lineTotalPaise)}`).join('\n');
    responseText = `Here is your clothing basket:\n\n${lines}\n\nTotal: ${money(msg.totalPaise)}\n\nWould you like to place this order?`;
    conversationState = 'AWAITING_CONFIRMATION';
  }
} else if (intent === 'stock_enquiry' && items.length > 0) {
  const lines = items.map(item => `• ${item.productName} (${item.size}/${item.colour}): ${item.inStock ? `${item.availableQuantity} ${item.unit} in stock` : 'currently out of stock'}`).join('\n');
  responseText = `${name}${lines}`;
} else if (intent === 'product_search' && items.length > 0) {
  const lines = items.slice(0, 10).map((item, i) => `${i + 1}. ${item.productName} (${item.brand}) — ${item.size}/${item.colour} — ${money(item.unitPricePaise)}/${item.unit} — ${item.inStock ? `${item.availableQuantity} available` : 'out of stock'}`).join('\n');
  responseText = `Here are the matching garments:\n\n${lines}\n\nWould you like to add any of these?`;
} else if (intent === 'create_order' && items.length > 0) {
  const lines = items.map((item, i) => {
    const custom = item.customTailoring ? ` — custom tailoring${measureSummary(item)}` : '';
    return `${i + 1}. ${item.productName} — ${item.requestedQuantity} ${item.requestedUnit} (${item.size}/${item.colour})${custom}`;
  }).join('\n');
  responseText = `${name}I have noted:\n\n${lines}\n\nTell me if you want to change the size, colour, quantity or measurements.`;
} else if (intent === 'provide_measurement') {
  responseText = `${name}Thanks, I have saved your measurements. Please tell me the garment and size/colour you want to tailor.`;
  conversationState = 'CART_ACTIVE';
} else {
  responseText = `${name}${prompt[language] || prompt.en}`;
  conversationState = 'IDLE';
}

return [{ json: { ...msg, action: 'send_response', responseText, needsConfirmation: false, conversationState } }];
