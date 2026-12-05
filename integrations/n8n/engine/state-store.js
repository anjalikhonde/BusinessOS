/*
  BUSINESSOS — Conversation State Store (workflow 13)

  Single persistence point for:
  - per-chat selected business
  - per-chat last conversation key (used to recover context if selection is lost)
  - deduplication of Telegram update_ids
  - per-conversation state (identity, entities, history, missing slots, stage,
    pending confirmation, last assistant response)

  Backed by n8n workflow static data, which is stored in the n8n database and
  survives restarts. This is intentionally a single writer so the rest of the
  system never mutates static data directly.

  LIMITATION: n8n static data is a single JSON blob flushed when an execution
  finishes. Two updates for the same chat processed at exactly the same time
  can overwrite each other. It is adequate for a single-user MVP; replace this
  workflow with Firestore/Redis/backend API before horizontal scaling.
*/

const input = $json || {};
const data = $getWorkflowStaticData('global');
data.chats = data.chats || {};
data.conversations = data.conversations || {};

const op = input.stateOp || 'noop';
const now = new Date().toISOString();

function reply(extra) {
  return [{ json: { ...input, ...extra } }];
}

function union(a, b) {
  const out = [];
  for (const value of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (value != null && !out.includes(value)) out.push(value);
  }
  return out;
}

function chatFor(chatId) {
  const key = String(chatId || '');
  const chat = data.chats[key] || {};
  chat.recentUpdateIds = Array.isArray(chat.recentUpdateIds) ? chat.recentUpdateIds : [];
  return { key, chat };
}

if (op === 'get_context') {
  const { key: chatId, chat } = chatFor(input.chatId);
  let selectedSlug = chat.selectedSlug || null;
  let conversationKey = input.conversationKey || chat.lastConversationKey || '';
  let stored = conversationKey ? (data.conversations[conversationKey] || null) : null;

  // Recovery: if the chat selection was lost, use the business recorded in the
  // last conversation for this chat. This is what prevents a selected GymOS
  // customer from being shown the global business menu again.
  let recoveredFromConversation = false;
  if (!selectedSlug && stored && stored.businessType) {
    selectedSlug = stored.businessType;
    recoveredFromConversation = true;
  }

  let selectionChanged = false;
  const requestedSlug = String(input.requestedSlug || input.startSlug || '').trim().toLowerCase();
  if (requestedSlug) {
    // Compare against the recovered business as well, so /start gym after a
    // state restart is not treated as a brand-new selection that wipes the draft.
    const previousSelected = chat.selectedSlug || (stored && stored.businessType) || null;
    selectionChanged = previousSelected !== requestedSlug;
    selectedSlug = requestedSlug;
    chat.selectedSlug = requestedSlug;
    chat.updatedAt = now;
    data.chats[chatId] = chat;
    // Switching business intentionally starts a different conversationKey.
    if (selectionChanged) {
      conversationKey = '';
      stored = null;
    }
  }

  return reply({
    selectedSlug,
    selectionChanged,
    recoveredFromConversation,
    storedConversation: stored,
    conversationKey: conversationKey || null,
    stateSource: recoveredFromConversation ? 'conversation_recovery' : (selectedSlug ? 'chat_selection' : 'none')
  });
}

if (op === 'resolve_selection') {
  const { key: chatId, chat } = chatFor(input.chatId);
  const slug = String(input.startSlug || input.requestedSlug || '').trim().toLowerCase();
  if (slug) {
    const changed = chat.selectedSlug !== slug;
    chat.selectedSlug = slug;
    chat.updatedAt = now;
    data.chats[chatId] = chat;
    return reply({ selectedSlug: slug, selectionChanged: changed });
  }
  return reply({ selectedSlug: chat.selectedSlug || null, selectionChanged: false });
}

if (op === 'dedupe') {
  const { key: chatId, chat } = chatFor(input.chatId);
  const updateId = String(input.updateId || input.providerMessageId || '');
  const duplicate = updateId === '' || chat.recentUpdateIds.includes(updateId);
  if (!duplicate) {
    chat.recentUpdateIds.push(updateId);
    if (chat.recentUpdateIds.length > 200) chat.recentUpdateIds = chat.recentUpdateIds.slice(-200);
    chat.updatedAt = now;
    data.chats[chatId] = chat;
  }
  return reply({ duplicate });
}

if (op === 'get_conversation') {
  const { chat } = chatFor(input.chatId);
  const key = String(input.conversationKey || chat.lastConversationKey || '');
  return reply({
    storedConversation: key ? (data.conversations[key] || null) : null,
    conversationKey: key || null
  });
}

if (op === 'set_conversation') {
  const key = String(input.conversationKey || '');
  const patch = input.conversationStatePatch;
  if (key && patch && typeof patch === 'object') {
    const existing = data.conversations[key] || {};
    const merged = {
      ...existing,
      ...patch,
      conversationKey: key,
      updatedAt: now
    };

    // Merge rather than replace nested state. A short follow-up must never
    // erase details collected on an earlier turn.
    merged.entities = { ...(existing.entities || {}), ...(patch.entities || {}) };
    if (patch.resetDraft === true) {
      merged.entities.items = [];
      merged.extractedItems = [];
      merged.resolvedItems = [];
      merged.collectedItems = [];
      merged.pendingConfirmation = null;
    }
    merged.providedInformation = union(existing.providedInformation, patch.providedInformation);
    merged.inferredInformation = union(existing.inferredInformation, patch.inferredInformation);
    merged.conversationHistory = Array.isArray(patch.conversationHistory)
      ? patch.conversationHistory
      : (existing.conversationHistory || []);

    data.conversations[key] = merged;

    const { key: chatId, chat } = chatFor(input.chatId || String(key).split(':telegram:')[1] || '');
    if (chatId) {
      chat.selectedSlug = merged.businessType || chat.selectedSlug || null;
      chat.lastConversationKey = key;
      chat.updatedAt = now;
      data.chats[chatId] = chat;
    }
    return reply({ stateSaved: true, savedConversation: merged });
  }
  return reply({ stateSaved: false });
}

if (op === 'delete_conversation') {
  const key = String(input.conversationKey || '');
  if (key && data.conversations[key]) {
    delete data.conversations[key];
    return reply({ stateDeleted: true });
  }
  return reply({ stateDeleted: false });
}

return reply({});
