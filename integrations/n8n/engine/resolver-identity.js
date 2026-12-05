/*
  BUSINESSOS — Telegram chat identity and selection detection (workflow 03)

  Reads a /start deep link, a bare business word ("gym"), or an explicit
  "switch to kirana" command. The selected business is resolved through the
  Conversation State Store in the same call, which also lets the store recover
  the business from the last conversation if the chat selection was lost.
*/

const msg = $json || {};

const BUSINESS_SLUGS = ['kirana', 'stationery', 'clothing', 'gym'];
const SLUG_ALIASES = {
  dukaan: 'kirana',
  grocery: 'kirana',
  kiranaos: 'kirana',
  stationeryos: 'stationery',
  clothingos: 'clothing',
  gymos: 'gym',
  fitness: 'gym'
};

function normaliseSlug(value) {
  const raw = String(value || '').trim().toLowerCase();
  return SLUG_ALIASES[raw] || raw;
}

const text = String(msg.text || '').trim();
const words = text.toLowerCase().split(/\s+/).filter(Boolean);
const bareWord = words.length === 1 ? normaliseSlug(words[0]) : '';

// "switch to kirana", "change to gym", "move to clothing"
const switchMatch = text.match(/^(?:switch|change|move)\s+(?:me\s+)?(?:to|over\s+to)?\s+([a-z]+)\b/i);
const switchSlug = switchMatch ? normaliseSlug(switchMatch[1]) : '';

const startSlug = msg.businessSlug ? normaliseSlug(msg.businessSlug) : '';
const wordSlug = BUSINESS_SLUGS.includes(bareWord) ? bareWord : '';
const explicitSlug = BUSINESS_SLUGS.includes(startSlug)
  ? startSlug
  : (BUSINESS_SLUGS.includes(switchSlug) ? switchSlug : wordSlug);

const invalidSlug = Boolean(msg.isStartCommand) && Boolean(msg.businessSlug) && !BUSINESS_SLUGS.includes(startSlug);
const explicitSelection = Boolean(explicitSlug);
const selectionRequested = Boolean(msg.isStartCommand) || explicitSelection;

return [{
  json: {
    ...msg,
    stateOp: 'get_context',
    requestedSlug: explicitSlug || null,
    startSlug: explicitSlug || null,
    invalidSlugRequested: invalidSlug,
    selectionRequested,
    explicitSelection,
    originalMessage: msg.originalMessage || msg.text || ''
  }
}];
