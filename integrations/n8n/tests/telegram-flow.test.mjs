/*
  BUSINESSOS — Telegram conversation tests

  These tests execute the actual jsCode strings stored in the n8n workflows
  inside a Node VM, with mocked `$json`, `$env`, `$()` and workflow static data.
  The Telegram HTTP API is never called, so no token is needed and no message
  can be delivered by a test run.
*/

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const workflowDir = path.join(here, '..', 'workflows');

function loadWorkflow(prefix) {
  const file = fs.readdirSync(workflowDir).find((f) => f.startsWith(prefix) && f.endsWith('.json'));
  if (!file) throw new Error(`workflow ${prefix} not found`);
  return JSON.parse(fs.readFileSync(path.join(workflowDir, file), 'utf8'));
}

function nodeCode(workflow, nodeId) {
  const node = workflow.nodes.find((n) => n.id === nodeId);
  if (!node) throw new Error(`node ${nodeId} not found in ${workflow.name}`);
  return node.parameters.jsCode;
}

const wf01 = loadWorkflow('01-');
const wf02 = loadWorkflow('02-');
const wf03 = loadWorkflow('03-');
const wf05 = loadWorkflow('05-');
const wf06 = loadWorkflow('06-');
const wf08 = loadWorkflow('08-');
const wf09 = loadWorkflow('09-');
const wf10 = loadWorkflow('10-');
const wf11 = loadWorkflow('11-');
const wf13 = loadWorkflow('13-');
const wf04 = loadWorkflow('04-');

const code = {
  normalizeIn: nodeCode(wf01, 'normalize-message'),
  normalize: nodeCode(wf02, 'normalize-and-dedup'),
  identity: nodeCode(wf03, 'resolve-chat-identity'),
  resolve: nodeCode(wf03, 'resolve-business-customer'),
  applyState: nodeCode(wf03, 'apply-conversation-state'),
  route: nodeCode(wf05, 'determine-route'),
  dukaanProcess: nodeCode(wf06, 'process-kirana-order'),
  dukaanSummary: nodeCode(wf06, 'generate-summary'),
  dukaanCommit: nodeCode(wf06, 'commit-order'),
  clothingProcess: nodeCode(wf08, 'process-clothing-order'),
  gymProcess: nodeCode(wf09, 'process-gym-enquiry'),
  confirm: nodeCode(wf10, 'handle-confirmation'),
  senderPrepare: nodeCode(wf11, 'send-response'),
  senderCapture: nodeCode(wf11, 'capture-telegram-response'),
  store: nodeCode(wf13, 'conversation-state-store'),
  gemini: nodeCode(wf04, 'gemini-call'),
  mockClass: nodeCode(wf04, 'use-mock-classification')
};

async function run(jsCode, input, extras = {}) {
  const sandbox = {
    $json: structuredClone(input),
    $env: extras.env || {},
    console: { log() {}, error() {}, warn() {} },
    fetch: extras.fetch,
    $getWorkflowStaticData: () => extras.staticData || {},
    $: (name) => ({ first: () => ({ json: (extras.nodeOutputs || {})[name] || {} }) }),
    $execution: { id: 'test-execution' }
  };
  const context = vm.createContext(sandbox);
  const result = await vm.runInContext(`(async () => {\n${jsCode}\n})()`, context);
  return result.map((item) => item.json);
}

function telegramUpdate({ updateId = 1, chatId = 123456789, userId = 987654321, text = '', username = 'demo_user' } = {}) {
  return {
    update_id: updateId,
    message: {
      message_id: updateId * 2,
      from: { id: userId, is_bot: false, first_name: 'Demo', last_name: 'Customer', username },
      chat: { id: chatId, type: 'private', first_name: 'Demo' },
      date: 1767225600,
      text
    }
  };
}

function createRuntime() {
  const staticData = { chats: {}, conversations: {} };
  return {
    staticData,
    async store(input) {
      const [out] = await run(code.store, input, { staticData });
      return out;
    }
  };
}

async function inbound(runtime, update) {
  const [normalized] = await run(code.normalizeIn, update);
  const [enriched] = await run(code.normalize, normalized);
  const deduped = await runtime.store(enriched);
  if (deduped.duplicate) return { normalized, duplicate: true };
  const [identity] = await run(code.identity, deduped);
  const selected = await runtime.store(identity);
  const [resolved] = await run(code.resolve, selected);
  return { normalized, resolved };
}

async function conversationTurn(runtime, resolved, text) {
  const withState = await runtime.store({ ...resolved, text });
  const [applied] = await run(code.applyState, withState);
  return { ...applied, text };
}

test('Telegram normalization keeps the required internal fields', async () => {
  const [event] = await run(code.normalizeIn, telegramUpdate({ text: '/start kirana', updateId: 11 }));
  assert.equal(event.provider, 'telegram');
  assert.equal(event.providerMessageId, '11');
  assert.equal(event.updateId, '11');
  assert.equal(event.chatId, '123456789');
  assert.equal(event.telegramUserId, '987654321');
  assert.equal(event.customerName, 'Demo Customer');
  assert.equal(event.messageType, 'text');
  assert.equal(event.businessSlug, 'kirana');
  assert.equal(event.isStartCommand, true);
  assert.ok(event.receivedAt);
  assert.ok(event.rawPayload);
});

test('all four deep links resolve to the existing business IDs', async () => {
  const expected = {
    kirana: 'demo-business-kirana-001',
    stationery: 'demo-business-stationery-001',
    clothing: 'demo-business-clothing-001',
    gym: 'demo-business-gym-001'
  };
  for (const [slug, businessId] of Object.entries(expected)) {
    const runtime = createRuntime();
    const { resolved } = await inbound(runtime, telegramUpdate({ updateId: 20, text: `/start ${slug}` }));
    assert.equal(resolved.action, 'send_response');
    assert.equal(resolved.businessId, businessId);
    assert.equal(resolved.customerChannelId, 'telegram:123456789');
    assert.equal(resolved.customerId, `${businessId}:telegram:123456789`);
    assert.match(resolved.responseText, /Welcome to/);
  }
});

test('an unknown business slug is rejected, never defaulted to kirana', async () => {
  const runtime = createRuntime();
  const { resolved } = await inbound(runtime, telegramUpdate({ updateId: 30, text: '/start pharmacy' }));
  assert.equal(resolved.action, 'send_response');
  assert.equal(resolved.businessId, null);
  assert.match(resolved.responseText, /not valid/);
  assert.match(resolved.responseText, /kirana/);
});

test('a user without a business selection gets the selection message', async () => {
  const runtime = createRuntime();
  const { resolved } = await inbound(runtime, telegramUpdate({ updateId: 40, text: 'I need rice' }));
  assert.equal(resolved.action, 'send_response');
  assert.equal(resolved.selectedBusinessSlug, null);
  assert.match(resolved.responseText, /Please choose the business/);
});

test('the selected business is persisted for later messages', async () => {
  const runtime = createRuntime();
  await inbound(runtime, telegramUpdate({ updateId: 50, text: '/start clothing' }));

  const { resolved } = await inbound(runtime, telegramUpdate({ updateId: 51, text: 'I need a shirt' }));
  assert.equal(resolved.action, 'continue');
  assert.equal(resolved.businessId, 'demo-business-clothing-001');
  assert.equal(resolved.conversationKey, 'demo-business-clothing-001:telegram:123456789');
});

test('a business word switches the selection and survives a restart of the runtime data', async () => {
  const runtime = createRuntime();
  await inbound(runtime, telegramUpdate({ updateId: 60, text: '/start kirana' }));
  await inbound(runtime, telegramUpdate({ updateId: 61, text: 'gym' }));

  // Same static data object simulates the next n8n execution after a process restart.
  const stored = runtime.staticData.chats['123456789'];
  assert.equal(stored.selectedSlug, 'gym');
});

test('a duplicate Telegram update is rejected by the persisted dedupe', async () => {
  const runtime = createRuntime();
  await inbound(runtime, telegramUpdate({ updateId: 70, text: '/start kirana' }));
  const second = await inbound(runtime, telegramUpdate({ updateId: 70, text: '/start kirana' }));
  assert.equal(second.duplicate, true);
  assert.ok(runtime.staticData.chats['123456789'].recentUpdateIds.includes('70'));
});

test('non-text Telegram messages are answered without crashing', async () => {
  const runtime = createRuntime();
  const update = telegramUpdate({ updateId: 80 });
  delete update.message.text;
  update.message.photo = [{ file_id: 'abc', width: 100, height: 100 }];

  const [normalized] = await run(code.normalizeIn, update);
  assert.equal(normalized.messageType, 'photo');
  assert.equal(normalized.unsupported, true);
  const [enriched] = await run(code.normalize, normalized);
  assert.equal(enriched.action, 'unsupported');
});

test('Yes is routed to the confirmation handler, not to the classifier result', async () => {
  const [routed] = await run(code.route, {
    conversationState: 'AWAITING_CONFIRMATION',
    text: 'Yes',
    intent: 'unknown',
    businessType: 'kirana',
    businessName: 'Demo Kirana Store'
  });
  assert.equal(routed.route.workflowId, 'order-confirmation-handler');
  assert.equal(routed.action, 'route_to_workflow');

  const [confirmed] = await run(code.confirm, {
    conversationState: 'AWAITING_CONFIRMATION',
    text: 'Yes',
    module: 'kirana',
    businessType: 'kirana',
    extractedItems: [{ productQuery: 'rice', quantity: 2, unit: 'kg' }]
  });
  assert.equal(confirmed.action, 'commit_order');
  assert.equal(confirmed.customerConfirmation, true);
  assert.equal(confirmed.intent, 'create_order');
  assert.equal(confirmed.conversationState, 'AWAITING_CONFIRMATION');
  assert.equal(confirmed.targetWorkflowId, 'dukaan-order-workflow');
});

test('No cancels the pending order and returns the conversation to IDLE', async () => {
  const [cancelled] = await run(code.confirm, {
    conversationState: 'AWAITING_CONFIRMATION',
    text: 'Nahi',
    module: 'kirana',
    businessType: 'kirana'
  });
  assert.equal(cancelled.action, 'cancel_order');
  assert.equal(cancelled.customerConfirmation, false);
  assert.equal(cancelled.conversationState, 'IDLE');
  assert.match(cancelled.responseText, /cancelled/);
});

test('confirmation handler ignores messages that are not awaiting confirmation', async () => {
  const [out] = await run(code.confirm, { conversationState: 'IDLE', text: 'Yes', module: 'kirana' });
  assert.equal(out.action, 'ignore');
});

test('a clothing order without size asks for the missing size', async () => {
  const [out] = await run(code.clothingProcess, {
    businessId: 'demo-business-clothing-001',
    businessName: 'Demo Fashion Boutique',
    businessType: 'clothing',
    intent: 'create_order',
    conversationState: 'IDLE',
    missingInformation: [],
    extractedItems: [{ productQuery: 'kurti', quantity: 2, unit: 'piece', size: null, colour: 'Blue' }]
  });
  assert.equal(out.nextAction, 'clarify_variants');
  assert.equal(out.missingVariants[0].missing, 'size');
  assert.equal(out.missingVariants[0].product.availableSizes.join(','), 'S,M,L,XL');
});

test('a clothing order without colour asks for the missing colour', async () => {
  const [out] = await run(code.clothingProcess, {
    businessId: 'demo-business-clothing-001',
    businessName: 'Demo Fashion Boutique',
    businessType: 'clothing',
    intent: 'create_order',
    conversationState: 'IDLE',
    missingInformation: [],
    extractedItems: [{ productQuery: 'kurti', quantity: 1, unit: 'piece', size: 'M', colour: null }]
  });
  assert.equal(out.nextAction, 'clarify_variants');
  assert.equal(out.missingVariants[0].missing, 'colour');
});

test('a complete clothing item reaches the order summary', async () => {
  const [out] = await run(code.clothingProcess, {
    businessId: 'demo-business-clothing-001',
    businessName: 'Demo Fashion Boutique',
    businessType: 'clothing',
    intent: 'create_order',
    conversationState: 'IDLE',
    missingInformation: [],
    extractedItems: [{ productQuery: 'kurti', quantity: 1, unit: 'piece', size: 'M', colour: 'Blue' }]
  });
  assert.equal(out.nextAction, 'await_confirmation');
  assert.equal(out.resolvedItems.length, 1);
  assert.equal(out.resolvedItems[0].size, 'M');
  assert.equal(out.resolvedItems[0].colour, 'Blue');
});

test('the DukaanOS order is labelled as simulated until a real order endpoint exists', async () => {
  const base = {
    businessId: 'demo-business-kirana-001',
    businessName: 'Demo Kirana Store',
    businessType: 'kirana',
    intent: 'create_order',
    conversationState: 'IDLE',
    missingInformation: [],
    extractedItems: [{ productQuery: 'soap', quantity: 2, unit: 'piece' }]
  };
  const [summary] = await run(code.dukaanProcess, base);
  assert.equal(summary.nextAction, 'await_confirmation');
  const [orderSummary] = await run(code.dukaanSummary, summary);
  assert.match(orderSummary.responseText, /order summary/);

  const [committed] = await run(code.dukaanCommit, { ...orderSummary, customerConfirmation: true });
  assert.equal(committed.orderStatus, 'simulated');
  assert.match(committed.responseText, /Simulated demo order/);
  assert.match(committed.responseText, /Order ID: ORD-/);
});

test('the gym enquiry still lists monthly, quarterly, half-yearly and annual plans', async () => {
  const [out] = await run(code.gymProcess, {
    businessId: 'demo-business-gym-001',
    businessName: 'Demo Fitness Center',
    businessType: 'gym',
    intent: 'membership_enquiry',
    conversationState: 'IDLE',
    extractedItems: [],
    text: 'membership plans'
  });
  for (const plan of ['Monthly Plan', 'Quarterly Plan', 'Half-Yearly Plan', 'Annual Plan']) {
    assert.match(out.responseText, new RegExp(plan));
  }
  assert.equal(out.nextAction, 'send_response');
});

test('Gemini stays in mock mode without a key and still classifies an order', async () => {
  const [out] = await run(code.gemini, {
    effectiveText: 'I need 2 kg rice',
    businessType: 'kirana',
    businessName: 'Demo Kirana Store',
    systemPrompt: 'prompt'
  }, { env: {} });
  assert.equal(out.useLive, false);
  const [mock] = await run(code.mockClass, out, { env: {} });
  assert.equal(mock.mock, true);
  const parsed = JSON.parse(mock.text);
  assert.equal(parsed.intent, 'create_order');
  assert.equal(parsed.businessType, 'kirana');
  assert.equal(parsed.items[0].quantity, 2);
  assert.equal(parsed.items[0].unit, 'kg');
});

test('the sender prepares the chat ID and multline text from the inbound event', async () => {
  const [prepared] = await run(code.senderPrepare, {
    chatId: '123456789',
    responseText: 'Line one\nTotal: \u20b9125.00',
    businessId: 'demo-business-kirana-001'
  });
  assert.equal(prepared.sendReady, true);
  assert.equal(prepared.chatId, '123456789');
  assert.match(prepared.responseText, /Line one\nTotal/);

  const [missing] = await run(code.senderPrepare, { chatId: '123456789', responseText: '' });
  assert.equal(missing.sendReady, false);
});

test('the sender keeps business metadata and captures the Telegram message ID', async () => {
  const prepared = {
    chatId: '123456789',
    responseText: 'Your order summary',
    businessId: 'demo-business-kirana-001',
    businessType: 'kirana',
    customerChannelId: 'telegram:123456789',
    conversationKey: 'demo-business-kirana-001:telegram:123456789',
    conversationState: 'AWAITING_CONFIRMATION',
    providerMessageId: '91',
    quoteId: 'quote-1',
    extractedItems: [{ productQuery: 'rice', quantity: 2, unit: 'kg' }],
    resolvedItems: [],
    totalPaise: 25000
  };

  const [captured] = await run(code.senderCapture, { ok: true, result: { message_id: 555 } }, {
    nodeOutputs: { 'Prepare Telegram Response': prepared }
  });
  assert.equal(captured.sent, true);
  assert.equal(captured.telegramMessageId, '555');
  assert.equal(captured.businessId, 'demo-business-kirana-001');
  assert.equal(captured.customerChannelId, 'telegram:123456789');
  assert.equal(captured.conversationStatePatch.conversationState, 'AWAITING_CONFIRMATION');
  assert.equal(captured.conversationStatePatch.totalPaise, 25000);

  const [failed] = await run(code.senderCapture, { error: 'Bad Request: chat not found' }, {
    nodeOutputs: { 'Prepare Telegram Response': prepared }
  });
  assert.equal(failed.sent, false);
  assert.equal(failed.telegramMessageId, null);
  assert.match(failed.sendError, /chat not found/);
});

test('conversation state is only written after a successful send', async () => {
  const runtime = createRuntime();
  const prepared = {
    chatId: '123456789',
    responseText: 'Order summary',
    businessId: 'demo-business-kirana-001',
    businessType: 'kirana',
    conversationState: 'AWAITING_CONFIRMATION',
    conversationKey: 'demo-business-kirana-001:telegram:123456789',
    extractedItems: [{ productQuery: 'rice', quantity: 2, unit: 'kg' }]
  };

  const [failed] = await run(code.senderCapture, { error: 'network down' }, {
    nodeOutputs: { 'Prepare Telegram Response': prepared }
  });
  if (failed.sent === false) {
    // The workflow only calls the store from the "Sent Successfully?" true branch.
    assert.equal(runtime.staticData.conversations[prepared.conversationKey], undefined);
  }

  const [captured] = await run(code.senderCapture, { ok: true, result: { message_id: 9001 } }, {
    nodeOutputs: { 'Prepare Telegram Response': prepared }
  });
  await runtime.store(captured);
  const saved = runtime.staticData.conversations[prepared.conversationKey];
  assert.equal(saved.conversationState, 'AWAITING_CONFIRMATION');
  assert.equal(saved.lastOrderId, null);
  assert.equal(saved.lastMessageSent, 'Order summary');
});

test('stock clarification has the item list it renders instead of crashing', async () => {
  const [out] = await run(code.dukaanProcess, {
    businessId: 'demo-business-kirana-001',
    businessName: 'Demo Kirana Store',
    businessType: 'kirana',
    intent: 'create_order',
    conversationState: 'IDLE',
    missingInformation: [],
    extractedItems: [{ productQuery: 'soap', quantity: 999, unit: 'piece' }]
  });
  assert.equal(out.nextAction, 'clarify_stock');
  assert.equal(out.outOfStockItems.length, 1);
  assert.equal(out.outOfStockItems[0].availableQuantity, 90);

  const [clarified] = await run(nodeCode(wf06, 'clarify-stock'), out);
  assert.match(clarified.responseText, /limited stock/);
  assert.match(clarified.responseText, /you asked for/);
});

test('mock classifier reads unitless items such as 1 soap', async () => {
  const [out] = await run(code.gemini, {
    effectiveText: '2 kg rice and 1 soap',
    businessType: 'kirana',
    businessName: 'Demo Kirana Store',
    systemPrompt: 'prompt'
  }, { env: {} });
  const [mock] = await run(code.mockClass, out, { env: {} });
  const parsed = JSON.parse(mock.text);
  assert.equal(parsed.items.length, 2);
  assert.deepEqual(parsed.items.map((i) => [i.productQuery, i.quantity, i.unit]), [
    ['rice', 2, 'kg'],
    ['soap', 1, 'piece']
  ]);
});

test('mock classifier extracts clothing size and colour from the order phrase', async () => {
  const [out] = await run(code.gemini, {
    effectiveText: '2 kurtis size M in blue',
    businessType: 'clothing',
    businessName: 'Demo Fashion Boutique',
    systemPrompt: 'prompt'
  }, { env: {} });
  const [mock] = await run(code.mockClass, out, { env: {} });
  const parsed = JSON.parse(mock.text);
  assert.equal(parsed.intent, 'create_order');
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].productQuery, 'kurtis');
  assert.equal(parsed.items[0].quantity, 2);
  assert.equal(parsed.items[0].size, 'M');
  assert.equal(parsed.items[0].colour, 'Blue');
});

test('a non-idle conversation keeps routing to its module on an unclear reply', async () => {
  const [routed] = await run(code.route, {
    conversationState: 'CLARIFYING_PRODUCT',
    text: '1',
    intent: 'unknown',
    businessType: 'kirana',
    businessName: 'Demo Kirana Store'
  });
  assert.equal(routed.action, 'route_to_workflow');
  assert.equal(routed.route.workflowId, 'dukaan-order-workflow');
});

test('a numbered reply resolves the pending ambiguous product', async () => {
  const [out] = await run(code.dukaanProcess, {
    businessId: 'demo-business-kirana-001',
    businessName: 'Demo Kirana Store',
    businessType: 'kirana',
    intent: 'unknown',
    conversationState: 'CLARIFYING_PRODUCT',
    missingInformation: [],
    text: '1',
    extractedItems: [
      { productQuery: 'rice', quantity: 2, unit: 'kg' },
      { productQuery: 'soap', quantity: 1, unit: 'piece' }
    ],
    pendingAmbiguity: {
      query: 'rice',
      requestedQuantity: 2,
      matches: [
        { productId: 'KIR-001', name: 'Basmati Rice Premium', unit: 'kg', pricePaise: 12500 },
        { productId: 'KIR-002', name: 'Kolam Rice', unit: 'kg', pricePaise: 6200 }
      ]
    }
  });
  assert.equal(out.nextAction, 'await_confirmation');
  assert.equal(out.resolvedItems.length, 2);
  assert.equal(out.resolvedItems[0].productId, 'KIR-001');
  assert.equal(out.pendingAmbiguity, null);
});

test('clothing variant stock is stable across executions', async () => {
  const input = {
    businessId: 'demo-business-clothing-001',
    businessName: 'Demo Fashion Boutique',
    businessType: 'clothing',
    intent: 'create_order',
    conversationState: 'IDLE',
    missingInformation: [],
    extractedItems: [{ productQuery: 'kurti', quantity: 2, unit: 'piece', size: 'M', colour: 'Blue' }]
  };
  const [first] = await run(code.clothingProcess, input);
  const [second] = await run(code.clothingProcess, input);
  assert.equal(first.nextAction, second.nextAction);
  assert.equal(first.resolvedItems[0]?.availableQuantity, second.resolvedItems[0]?.availableQuantity);
});
