/*
  BUSINESSOS — Direct intent responses (workflow 05)

  Greetings, repeats, handoffs and fallbacks are business-specific. They never
  show the global business menu to a customer who already selected a business.
*/

const msg = $json || {};
const intent = String(msg.intent || 'unknown');
const type = msg.businessType || '';
const name = msg.businessName || 'BusinessOS';
const customerName = msg.entities && msg.entities.customerName ? `, ${msg.entities.customerName}` : '';

const help = {
  kirana: 'Tell me what groceries you need, or ask about a product, price or your total.',
  stationery: 'Tell me the stationery or books you need, or ask about a brand, price or your total.',
  clothing: 'Tell me the garment you want, with size and colour if you know them.',
  gym: 'Ask about membership plans, prices, a trial session, timings or personal training.'
};

const welcome = {
  kirana: 'Welcome to Demo Kirana Store! What groceries can I get for you?',
  stationery: 'Welcome to Demo Stationery Shop! What stationery or books do you need?',
  clothing: 'Welcome to Demo Fashion Boutique! What are you looking for today?',
  gym: 'Welcome to Demo Fitness Center! Are you looking for membership prices, a trial session, or personal training?'
};

let responseText = '';
let needsConfirmation = false;

if (intent === 'repeat_response') {
  const last = msg.lastAssistantResponse || (msg.entities && msg.entities.lastAssistantResponse) || '';
  responseText = last
    ? `Here is what I said:\n\n${last}`
    : `I don't have an earlier message to repeat. ${help[type] || 'How can I help?'}`;
} else if (intent === 'greeting') {
  responseText = `${welcome[type] || `Hello${customerName}! How can I help?`}`;
} else if (intent === 'human_handoff') {
  responseText = 'I\'ll ask our team to contact you. Please share the best number to reach you, or continue here and I\'ll help with what I can.';
} else if (intent === 'switch_business') {
  responseText = 'Sure — please tell me which business you want: kirana, stationery, clothing or gym.';
} else {
  const last = msg.lastAssistantResponse ? ` ${msg.lastAssistantResponse}` : '';
  responseText = `I didn't quite catch that${customerName}. You're still chatting with ${name}. ${help[type] || 'Could you rephrase?'}${last ? '' : ''}`;
}

return [{ json: { ...msg, action: 'send_response', responseText, needsConfirmation, conversationStage: msg.conversationStage || 'enquiry' } }];
