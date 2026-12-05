/*
  BUSINESSOS — GymOS enquiry and membership workflow (workflow 09)

  Gym language only: membership plans, fitness assessments, timings, trials and
  personal training. This node never talks about carts, groceries, products or
  product orders.

  Slot filling is shared with the understanding engine:
  plan -> name -> optional start date/timing -> confirmation -> lead.

  Prices and benefits come from the demo plan catalogue only. Trainer
  availability and personal-training charges are never invented.
*/

const msg = $json || {};
const language = String(msg.language || 'en');
const intent = String(msg.intent || 'unknown');
const text = String(msg.text || msg.originalMessage || '').trim();
const lower = text.toLowerCase();
const entities = msg.entities || {};
const leadData = { ...(msg.leadData || {}) };

const gymPlans = [
  { id: 'GYM-001', name: 'Daily Pass', durationValue: 1, durationUnit: 'day', pricePaise: 15000, benefits: ['Gym floor access for one day', 'Use of standard equipment during staffed hours'] },
  { id: 'GYM-002', name: 'Monthly Plan', durationValue: 1, durationUnit: 'month', pricePaise: 120000, benefits: ['Gym floor access for 30 days', 'Basic fitness orientation', 'Locker use subject to availability'] },
  { id: 'GYM-003', name: 'Quarterly Plan', durationValue: 3, durationUnit: 'month', pricePaise: 300000, benefits: ['Gym floor access for 90 days', 'One fitness assessment', 'Basic workout guidance'] },
  { id: 'GYM-004', name: 'Half-Yearly Plan', durationValue: 6, durationUnit: 'month', pricePaise: 540000, benefits: ['Gym floor access for 180 days', 'Two fitness assessments', 'Basic workout guidance'] },
  { id: 'GYM-005', name: 'Annual Plan', durationValue: 1, durationUnit: 'year', pricePaise: 900000, benefits: ['Gym floor access for 365 days', 'Periodic fitness assessments', 'Basic workout guidance'] }
];

const money = (paise) => `\u20b9${(Number(paise || 0) / 100).toLocaleString('en-IN')}`;
const durationLabel = (plan) => `${plan.durationValue} ${plan.durationUnit}${plan.durationValue > 1 ? 's' : ''}`;

function planByName(value) {
  const q = String(value || '').toLowerCase().trim();
  if (!q) return null;
  return gymPlans.find(p => p.name.toLowerCase() === q)
    || gymPlans.find(p => p.name.toLowerCase().includes(q) || q.includes(p.name.toLowerCase()))
    || null;
}

function planByDuration(value) {
  const q = String(value || '').toLowerCase();
  if (!q) return null;
  if (/\b(daily|day\s*pass|one\s*day|1\s*day)\b/.test(q)) return gymPlans[0];
  if (/\b(quarter|3\s*month|three\s*month|90\s*day)\b/.test(q)) return gymPlans[2];
  if (/\b(half|6\s*month|six\s*month|180\s*day)\b/.test(q)) return gymPlans[3];
  if (/\b(annual|yearly|1\s*year|one\s*year|12\s*month|365\s*day)\b/.test(q)) return gymPlans[4];
  if (/\b(monthly|1\s*month|one\s*month|30\s*day)\b/.test(q)) return gymPlans[1];
  return null;
}

function planFromText(value) {
  const q = String(value || '').trim();
  if (/^\d+$/.test(q)) {
    const index = parseInt(q, 10) - 1;
    return gymPlans[index] || null;
  }
  return planByName(q) || planByDuration(q);
}

// Merge extracted information into the persisted lead data.
if (entities.customerName) leadData.customerName = entities.customerName;
if (entities.customerPhone) leadData.customerPhone = entities.customerPhone;
if (entities.preferredStartDate) leadData.preferredStartDate = entities.preferredStartDate;
if (entities.preferredWorkoutTiming) leadData.preferredWorkoutTiming = entities.preferredWorkoutTiming;
if (entities.wantsPersonalTrainer === true) leadData.wantsPersonalTrainer = true;
if (entities.wantsTrial === true) leadData.wantsTrial = true;

let selectedPlan = planByName(entities.membershipPlan)
  || planByDuration(entities.membershipDuration || entities.membershipPlan)
  || planByName(leadData.selectedPlanName)
  || planFromText(text);

// A bare number is a plan choice while we are showing the plan list.
if (!selectedPlan && /^\d+$/.test(text) && ['PLAN_ENQUIRY', 'PLAN_SELECTION'].includes(msg.conversationState)) {
  selectedPlan = gymPlans[parseInt(text, 10) - 1] || null;
}

// In COLLECTING_NAME the customer's whole reply is usually their name.
if (!leadData.customerName && msg.conversationState === 'COLLECTING_NAME') {
  const candidate = text.replace(/^(my\s+name\s+is|name\s+is|i\s+am|i'm|this\s+is)\s+/i, '').trim();
  if (candidate && candidate.length <= 60 && !/^(yes|no|price|prices|plan|plans|membership|what|how)\b/i.test(candidate)) {
    leadData.customerName = candidate;
  }
}

if (selectedPlan) {
  leadData.selectedPlanId = selectedPlan.id;
  leadData.selectedPlanName = selectedPlan.name;
  leadData.planPricePaise = selectedPlan.pricePaise;
  leadData.planDuration = durationLabel(selectedPlan);
}

const wantsTrial = Boolean(leadData.wantsTrial || entities.wantsTrial);
const wantsTrainer = Boolean(leadData.wantsPersonalTrainer || entities.wantsPersonalTrainer);

const headers = {
  en: 'Here are our membership plans',
  hi: 'हमारे मेंबरशिप प्लान ये हैं',
  hinglish: 'Hamare membership plans ye hain',
  mr: 'आमचे मेंबरशिप प्लॅन हे आहेत'
};
const welcome = {
  en: 'Welcome to the fitness center! I can help with membership plans, prices, timings, a trial session or personal training. What would you like to know?',
  hi: 'फिटनेस सेंटर में आपका स्वागत है! मेंबरशिप प्लान, कीमत, समय, ट्रायल सेशन या पर्सनल ट्रेनिंग के बारे में पूछिए।',
  hinglish: 'Fitness center mein aapka swagat hai! Membership plans, price, timings, trial session ya personal training ke baare mein poochhiye.',
  mr: 'फिटनेस सेंटरमध्ये आपले स्वागत आहे! मेंबरशिप प्लॅन, किंमत, वेळ, ट्रायल सेशन किंवा पर्सनल ट्रेनिंगबद्दल विचारा.'
};

function planListText() {
  const lines = gymPlans.map((plan, i) => `${i + 1}. ${plan.name} — ${durationLabel(plan)} — ${money(plan.pricePaise)}`).join('\n');
  let out = `${headers[language] || headers.en} at ${msg.businessName || 'our gym'}:\n\n${lines}`;
  if (wantsTrial) {
    out += '\n\nA trial session is available. Tell me a day and time that suits you and I will note it for the team.';
  }
  if (wantsTrainer) {
    out += '\n\nPersonal training is available. Our team will confirm trainer availability and charges with you.';
  }
  out += `\n\nReply with a plan number (1-${gymPlans.length}) or ask about a specific plan.`;
  return out;
}

function planDetailText(plan) {
  const benefits = plan.benefits.map(b => `• ${b}`).join('\n');
  let out = `${plan.name} — ${durationLabel(plan)} — ${money(plan.pricePaise)}\n\n${benefits}`;
  if (wantsTrial) out += '\n\nA trial session is also available.';
  if (wantsTrainer) out += '\n\nPersonal training is available; the team will confirm trainer availability and charges.';
  out += '\n\nWould you like to register your interest in this plan?';
  return out;
}

let responseText = '';
let nextAction = 'send_response';
let needsConfirmation = false;
let conversationState = msg.conversationState || 'IDLE';

const selectedByNumber = Boolean(selectedPlan) && /^\d+$/.test(text) && ['PLAN_ENQUIRY', 'PLAN_SELECTION'].includes(msg.conversationState);
const affirmativeAfterPlan = ['PLAN_ENQUIRY', 'PLAN_SELECTION'].includes(msg.conversationState) && /^(yes|y|yeah|yep|sure|ok|okay|haan|han|register|join|sign\s*up)\b/i.test(lower);

// Confirmation of the membership enquiry summary.
if (msg.customerConfirmation === true && selectedPlan && leadData.customerName) {
  const start = leadData.preferredStartDate ? `\nPreferred start: ${leadData.preferredStartDate}` : '';
  const timing = leadData.preferredWorkoutTiming ? `\nPreferred timing: ${leadData.preferredWorkoutTiming}` : '';
  const trainer = leadData.wantsPersonalTrainer ? '\nPersonal training interest: yes' : '';
  const trial = leadData.wantsTrial ? '\nTrial session interest: yes' : '';
  responseText = `Your membership enquiry has been recorded.\n\nName: ${leadData.customerName}\nPlan: ${selectedPlan.name} (${durationLabel(selectedPlan)}) — ${money(selectedPlan.pricePaise)}${start}${timing}${trainer}${trial}\n\nOur team will contact you to complete the registration.`;
  conversationState = 'ENQUIRY_COMPLETED';
  nextAction = 'create_lead';
} else if (intent === 'greeting') {
  responseText = welcome[language] || welcome.en;
  conversationState = 'IDLE';
} else if (intent === 'membership_registration' || intent === 'provide_name' || intent === 'provide_schedule' || intent === 'select_option' || intent === 'create_order' || selectedByNumber || affirmativeAfterPlan || (msg.conversationState === 'COLLECTING_NAME' && leadData.customerName)) {
  if (!selectedPlan) {
    responseText = `Which membership plan would you like? Reply with the plan number:\n\n${gymPlans.map((p, i) => `${i + 1}. ${p.name} — ${durationLabel(p)} — ${money(p.pricePaise)}`).join('\n')}`;
    conversationState = 'PLAN_SELECTION';
  } else if (!leadData.customerName) {
    responseText = `Great — ${selectedPlan.name} (${durationLabel(selectedPlan)}, ${money(selectedPlan.pricePaise)}).\n\nTo register your interest, please tell me your full name.`;
    conversationState = 'COLLECTING_NAME';
  } else {
    const start = leadData.preferredStartDate ? `\nPreferred start: ${leadData.preferredStartDate}` : '\nPreferred start: to be confirmed';
    const timing = leadData.preferredWorkoutTiming ? `\nPreferred timing: ${leadData.preferredWorkoutTiming}` : '';
    responseText = `Please confirm your membership enquiry:\n\nName: ${leadData.customerName}\nPlan: ${selectedPlan.name} (${durationLabel(selectedPlan)}) — ${money(selectedPlan.pricePaise)}${start}${timing}\n\nReply "Yes" to record this enquiry or "No" to cancel.`;
    needsConfirmation = true;
    conversationState = 'AWAITING_CONFIRMATION';
  }
} else if (intent === 'provide_measurement') {
  responseText = welcome[language] || welcome.en;
  conversationState = 'IDLE';
} else if (selectedPlan && (intent === 'membership_enquiry' || intent === 'price_enquiry' || intent === 'product_search')) {
  responseText = planDetailText(selectedPlan);
  conversationState = 'PLAN_ENQUIRY';
} else if (intent === 'membership_enquiry' || intent === 'price_enquiry' || intent === 'product_search' || intent === 'unknown') {
  responseText = planListText();
  conversationState = 'PLAN_ENQUIRY';
} else {
  responseText = welcome[language] || welcome.en;
  conversationState = 'IDLE';
}

return [{
  json: {
    ...msg,
    module: 'gym',
    responseText,
    needsConfirmation,
    nextAction,
    conversationState,
    leadData,
    availablePlans: gymPlans,
    language
  }
}];
