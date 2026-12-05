/*
  BUSINESSOS — DukaanOS enquiry answers (workflow 06, node "Handle Search/Price/Stock Enquiry")

  Uses only catalogue data resolved by the previous node. Never invents prices
  or stock. For a multi-item cart it shows the full basket and total.
*/

const msg = $json || {};
const items = Array.isArray(msg.resolvedItems) ? msg.resolvedItems : [];
const intent = String(msg.intent || 'unknown');
const name = msg.entities && msg.entities.customerName ? `${msg.entities.customerName}, ` : '';
const money = (paise) => `\u20b9${(Number(paise || 0) / 100).toFixed(2)}`;

let responseText = '';
let conversationState = items.length ? 'CART_ACTIVE' : 'IDLE';

if (intent === 'price_enquiry' && items.length > 0) {
  if (items.length === 1) {
    const item = items[0];
    responseText = `${name}${item.productName} (${item.brand}) is ${money(item.unitPricePaise)} per ${item.unit}.`;
  } else {
    const lines = items.map((item, i) => `${i + 1}. ${item.productName} \u2014 ${item.requestedQuantity} ${item.requestedUnit} \u00d7 ${money(item.unitPricePaise)} = ${money(item.lineTotalPaise)}`).join('\n');
    responseText = `Here is your basket:\n\n${lines}\n\nTotal: ${money(msg.totalPaise)}\n\nWould you like to place this order?`;
    conversationState = 'AWAITING_CONFIRMATION';
  }
} else if (intent === 'stock_enquiry' && items.length > 0) {
  const lines = items.map(item => `\u2022 ${item.productName}: ${item.inStock ? `${item.availableQuantity} ${item.unit} in stock` : 'currently out of stock'}`).join('\n');
  responseText = `${name}${lines}`;
} else if (intent === 'product_search' && items.length > 0) {
  const lines = items.slice(0, 10).map((item, i) => `${i + 1}. ${item.productName} (${item.brand}) \u2014 ${money(item.unitPricePaise)}/${item.unit} \u2014 ${item.inStock ? `${item.availableQuantity} ${item.unit} available` : 'out of stock'}`).join('\n');
  responseText = `Here are the matching products:\n\n${lines}\n\nWould you like to add any of these?`;
} else if (items.length > 0 && intent === 'create_order') {
  const lines = items.map((item, i) => `${i + 1}. ${item.productName} \u2014 ${item.requestedQuantity} ${item.requestedUnit}`).join('\n');
  responseText = `${name}I have noted:\n\n${lines}\n\nTell me if you want to change any quantity, or ask for the total.`;
} else if (msg.entities && msg.entities.deliveryDate) {
  responseText = `${name}I have noted the delivery preference for ${msg.entities.deliveryDate}. What groceries would you like?`;
} else {
  responseText = `${name}What would you like from the store? You can list items like "2 kg rice and one soap", or ask about a product or price.`;
  conversationState = 'IDLE';
}

return [{ json: { ...msg, action: 'send_response', responseText, needsConfirmation: false, conversationState } }];
