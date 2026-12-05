/*
  BUSINESSOS — multi-turn conversational intelligence tests

  These tests run the actual Code-node sources from the workflow JSON through
  the same order as production:

    inbound -> resolver -> persisted state -> Gemini (mock) -> situation merge
    -> router -> module -> Telegram sender capture -> state store

  Gemini HTTP and Telegram HTTP are never called. The deterministic mock in
  workflow 04 is used, exactly as it is when MOCK_MODE=true or no API key exists.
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
const wf04 = loadWorkflow('04-');
const wf05 = loadWorkflow('05-');
const wf06 = loadWorkflow('06-');
const wf07 = loadWorkflow('07-');
const wf08 = loadWorkflow('08-');
const wf09 = loadWorkflow('09-');
const wf10 = loadWorkflow('10-');
const wf11 = loadWorkflow('11-');
const wf13 = loadWorkflow('13-');

const code = {
  normalizeIn: nodeCode(wf01, 'normalize-message'),
  normalize: nodeCode(wf02, 'normalize-and-dedup'),
  identity: nodeCode(wf03, 'resolve-chat-identity'),
  resolve: nodeCode(wf03, 'resolve-business-customer'),
  applyState: nodeCode(wf03, 'apply-conversation-state'),
  store: nodeCode(wf13, 'conversation-state-store'),

  prompt: nodeCode(wf04, 'build-gemini-prompt'),
  gemini: nodeCode(wf04, 'gemini-call'),
  mockClass: nodeCode(wf04, 'use-mock-classification'),
  parse: nodeCode(wf04, 'parse-gemini-response'),

  route: nodeCode(wf05, 'determine-route'),
  direct: nodeCode(wf05, 'handle-direct-intent'),
  confirm: nodeCode(wf10, 'handle-confirmation'),

  dukaanProcess: nodeCode(wf06, 'process-kirana-order'),
  dukaanSummary: nodeCode(wf06, 'generate-summary'),
  dukaanCommit: nodeCode(wf06, 'commit-order'),
  dukaanEnquiry: nodeCode(wf06, 'handle-enquiry'),
  dukaanClarifyAmbiguous: nodeCode(wf06, 'clarify-ambiguous'),
  dukaanClarifyStock: nodeCode(wf06, 'clarify-stock'),

  stationeryProcess: nodeCode(wf07, 'process-stationery-order'),
  stationerySummary: nodeCode(wf07, 'generate-summary'),
  stationeryCommit: nodeCode(wf07, 'commit-order'),
  stationeryEnquiry: nodeCode(wf07, 'handle-enquiry'),
  stationeryClarifyAmbiguous: nodeCode(wf07, 'clarify-ambiguous'),

  clothingProcess: nodeCode(wf08, 'process-clothing-order'),
  clothingSummary: nodeCode(wf08, 'generate-summary'),
  clothingCommit: nodeCode(wf08, 'commit-order'),
  clothingEnquiry: nodeCode(wf08, 'handle-enquiry'),
  clothingClarifyVariants: nodeCode(wf08, 'clarify-variants'),

  gymProcess: nodeCode(wf09, 'process-gym-enquiry'),
  gymCreateLead: nodeCode(wf09, 'create-lead'),

  senderPrepare: nodeCode(wf11, 'send-response'),
  senderCapture: nodeCode(wf11, 'capture-telegram-response')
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

function telegramUpdate({ updateId = 1, chatId = 123456789, userId = 987654321, text = '' } = {}) {
  return {
    update_id: updateId,
    message: {
      message_id: updateId * 2,
      from: { id: userId, is_bot: false, first_name: 'Demo', last_name: 'Customer', username: 'demo_user' },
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
    updateId: 1000,
    messageId: 5000,
    async store(input) {
      const [out] = await run(code.store, input, { staticData });
      return out;
    }
  };
}

async function inbound(runtime, text) {
  const updateId = ++runtime.updateId;
  const [normalized] = await run(code.normalizeIn, telegramUpdate({ updateId, text }));
  const [enriched] = await run(code.normalize, normalized);
  const deduped = await runtime.store(enriched);
  assert.equal(deduped.duplicate, false, 'unexpected duplicate update');
  const [identity] = await run(code.identity, deduped);
  const selected = await runtime.store(identity);
  const [resolved] = await run(code.resolve, selected);
  return resolved;
}

async function persistSent(runtime, output) {
  const [prepared] = await run(code.senderPrepare, output);
  assert.equal(prepared.sendReady, true, `response was not sendable: ${JSON.stringify(output)}`);
  const [captured] = await run(code.senderCapture, {
    ok: true,
    result: { message_id: ++runtime.messageId }
  }, { nodeOutputs: { 'Prepare Telegram Response': prepared } });
  assert.equal(captured.sent, true);
  await runtime.store(captured);
  return captured;
}

async function moduleResponse(businessType, routed) {
  if (businessType === 'kirana') {
    let [out] = await run(code.dukaanProcess, routed);
    if (out.nextAction === 'await_confirmation') [out] = await run(code.dukaanSummary, out);
    else if (out.nextAction === 'commit_order') [out] = await run(code.dukaanCommit, out);
    else if (out.nextAction === 'clarify_ambiguous') [out] = await run(code.dukaanClarifyAmbiguous, out);
    else if (out.nextAction === 'clarify_stock') [out] = await run(code.dukaanClarifyStock, out);
    else [out] = await run(code.dukaanEnquiry, out);
    return out;
  }
  if (businessType === 'stationery') {
    let [out] = await run(code.stationeryProcess, routed);
    if (out.nextAction === 'await_confirmation') [out] = await run(code.stationerySummary, out);
    else if (out.nextAction === 'commit_order') [out] = await run(code.stationeryCommit, out);
    else if (out.nextAction === 'clarify_ambiguous') [out] = await run(code.stationeryClarifyAmbiguous, out);
    else [out] = await run(code.stationeryEnquiry, out);
    return out;
  }
  if (businessType === 'clothing') {
    let [out] = await run(code.clothingProcess, routed);
    if (out.nextAction === 'await_confirmation') [out] = await run(code.clothingSummary, out);
    else if (out.nextAction === 'commit_order') [out] = await run(code.clothingCommit, out);
    else if (out.nextAction === 'clarify_variants') [out] = await run(code.clothingClarifyVariants, out);
    else [out] = await run(code.clothingEnquiry, out);
    return out;
  }
  if (businessType === 'gym') {
    let [out] = await run(code.gymProcess, routed);
    if (out.nextAction === 'create_lead') [out] = await run(code.gymCreateLead, out);
    return out;
  }
  throw new Error(`unknown business ${businessType}`);
}

async function turn(runtime, text) {
  const resolved = await inbound(runtime, text);

  // Selection, unsupported message or the global business menu.
  if (resolved.action === 'send_response') {
    await persistSent(runtime, resolved);
    return { resolved, responseText: resolved.responseText, stage: 'direct' };
  }

  const withState = await runtime.store(resolved);
  const [applied] = await run(code.applyState, withState);

  const [ctx] = await run(code.prompt, applied);
  const [preparedGemini] = await run(code.gemini, ctx, { env: {} });
  const [mock] = await run(code.mockClass, preparedGemini, { env: {} });
  const [understood] = await run(code.parse, mock);
  const [routed] = await run(code.route, understood);

  let output;
  if (routed.action === 'handle_directly') {
    [output] = await run(code.direct, routed);
  } else if (routed.action === 'route_to_workflow' && routed.route.workflowId === 'order-confirmation-handler') {
    [output] = await run(code.confirm, routed);
    if (output.action === 'commit_order') {
      const moduleInput = { ...routed, ...output };
      output = await moduleResponse(output.targetWorkflowId.startsWith('gym') ? 'gym' : routed.businessType, moduleInput);
    }
  } else if (routed.action === 'route_to_workflow') {
    output = await moduleResponse(routed.businessType, routed);
  } else {
    [output] = await run(code.direct, routed);
  }

  if (!output.responseText) {
    // e.g. confirmation handler asked to ignore
    return { resolved, understood, routed, output, responseText: '', stage: 'ignored' };
  }

  const captured = await persistSent(runtime, output);
  return { resolved, understood, routed, output, captured, responseText: output.responseText, stage: 'reply' };
}

function conversation(runtime, chatId = 123456789) {
  const chat = runtime.staticData.chats[String(chatId)] || {};
  if (chat.lastConversationKey && runtime.staticData.conversations[chat.lastConversationKey]) {
    return runtime.staticData.conversations[chat.lastConversationKey];
  }
  const key = Object.keys(runtime.staticData.conversations).find(k => k.includes(`telegram:${chatId}`));
  return key ? runtime.staticData.conversations[key] : null;
}

test('gym selection survives and "prices" answers gym membership prices', async () => {
  const runtime = createRuntime();
  await turn(runtime, '/start gym');
  const prices = await turn(runtime, 'prices');

  assert.match(prices.responseText, /Monthly Plan/);
  assert.match(prices.responseText, /Quarterly Plan/);
  assert.match(prices.responseText, /Annual Plan/);
  assert.doesNotMatch(prices.responseText, /Please choose the business/);
  assert.equal(prices.understood.businessType, 'gym');
  assert.equal(conversation(runtime).businessType, 'gym');
});

test('gym slot filling collects plan and name, then a contextual "yes" creates a simulated lead', async () => {
  const runtime = createRuntime();
  await turn(runtime, 'gym');
  const selected = await turn(runtime, 'monthly plan');
  assert.match(selected.responseText, /Monthly Plan/);

  const named = await turn(runtime, 'my name is Ravi');
  assert.match(named.responseText, /confirm your membership enquiry/i);
  assert.match(named.responseText, /Ravi/);
  assert.equal(conversation(runtime).conversationState, 'AWAITING_CONFIRMATION');

  const confirmed = await turn(runtime, 'yes');
  assert.match(confirmed.responseText, /membership enquiry has been recorded/i);
  assert.match(confirmed.responseText, /Simulated demo enquiry/i);
  assert.match(confirmed.responseText, /Monthly Plan/);
  assert.equal(conversation(runtime).conversationState, 'ENQUIRY_COMPLETED');
});

test('an explicit business switch changes the module and keeps the previous business isolated', async () => {
  const runtime = createRuntime();
  await turn(runtime, 'kirana');
  const order = await turn(runtime, '2 kg toor dal');
  assert.match(order.responseText, /order summary/i);

  const switched = await turn(runtime, 'switch to gym');
  assert.match(switched.responseText, /Fitness Center/);

  const prices = await turn(runtime, 'prices');
  assert.match(prices.responseText, /Quarterly Plan/);
  assert.doesNotMatch(prices.responseText, /rice/i);
  assert.equal(conversation(runtime).businessType, 'gym');
});

test('a quantity correction updates the existing cart line', async () => {
  const runtime = createRuntime();
  await turn(runtime, 'kirana');
  await turn(runtime, '2 kg toor dal');

  const corrected = await turn(runtime, 'make toor dal 5 kg');
  assert.match(corrected.responseText, /5 kg/);
  assert.doesNotMatch(corrected.responseText, /2 kg/);
  assert.equal(corrected.output.resolvedItems.filter(i => /dal/i.test(i.productName)).length, 1);
});

test('adding and removing cart items keeps the cart in sync', async () => {
  const runtime = createRuntime();
  await turn(runtime, 'kirana');
  await turn(runtime, '2 kg toor dal');
  const added = await turn(runtime, 'add one soap');
  assert.match(added.responseText, /Toor Dal/i);
  assert.match(added.responseText, /Bath Soap/i);

  const removed = await turn(runtime, 'remove toor dal');
  assert.doesNotMatch(removed.responseText, /Toor Dal/i);
  assert.match(removed.responseText, /Bath Soap/i);
});

test('stationery ambiguity is resolved by a numbered reply', async () => {
  const runtime = createRuntime();
  await turn(runtime, 'stationery');
  const asked = await turn(runtime, '10 notebooks and 5 staplers');
  assert.match(asked.responseText, /Multiple|matching|which|options|notebook/i);

  const picked = await turn(runtime, '2');
  assert.match(picked.responseText, /order summary/i);
  assert.equal(picked.output.resolvedItems.length, 2);
});

test('custom clothing asks for all four measurements and then summarises the order', async () => {
  const runtime = createRuntime();
  await turn(runtime, 'clothing');
  const asked = await turn(runtime, 'custom kurti size M in blue');
  assert.match(asked.responseText, /chest\/bust/i);
  assert.equal(asked.output.conversationState, 'COLLECTING_MEASUREMENTS');

  const measured = await turn(runtime, 'chest 38 waist 32 hips 40 shoulder 16');
  assert.match(measured.responseText, /order summary/i);
  assert.equal(measured.output.resolvedItems[0].size, 'M');
  assert.equal(measured.output.resolvedItems[0].colour, 'Blue');
  assert.equal(measured.output.resolvedItems[0].measurements.chestBust, 38);
  assert.equal(measured.output.resolvedItems[0].measurements.hips, 40);
  assert.equal(measured.output.resolvedItems[0].measurements.shoulder, 16);
});

test('ready-made clothing asks for size and colour, not body measurements', async () => {
  const runtime = createRuntime();
  await turn(runtime, 'clothing');
  const asked = await turn(runtime, 'one kurti');
  assert.match(asked.responseText, /size/i);
  assert.match(asked.responseText, /colour/i);
  assert.doesNotMatch(asked.responseText, /chest\/bust|waist|hips|shoulder/i);
});

test('gym trial and personal-training questions stay in fitness language', async () => {
  const runtime = createRuntime();
  await turn(runtime, 'gym');
  const answer = await turn(runtime, 'do you have a trial session and personal trainer?');
  assert.match(answer.responseText, /trial/i);
  assert.match(answer.responseText, /personal training/i);
  assert.doesNotMatch(answer.responseText, /cart|grocery|add to cart/i);
});

test('Hindi input keeps the Hindi acknowledgement for gym plans', async () => {
  const runtime = createRuntime();
  await turn(runtime, 'gym');
  const answer = await turn(runtime, 'मेंबरशिप की कीमत क्या है?');
  assert.equal(answer.understood.language, 'hi');
  assert.match(answer.responseText, /हमारे/);
  assert.match(answer.responseText, /Monthly Plan/);
});

test('a same-business check-in does not wipe an active cart awaiting confirmation', async () => {
  const runtime = createRuntime();
  await turn(runtime, 'kirana');
  await turn(runtime, '2 kg toor dal');
  assert.equal(conversation(runtime).conversationState, 'AWAITING_CONFIRMATION');

  const checkIn = await turn(runtime, 'kirana');
  assert.match(checkIn.responseText, /currently chatting with Demo Kirana Store/i);
  assert.equal(conversation(runtime).conversationState, 'AWAITING_CONFIRMATION');
  assert.equal(conversation(runtime).extractedItems[0].productQuery, 'toor dal');

  const confirmed = await turn(runtime, 'yes');
  assert.match(confirmed.responseText, /Simulated demo order/i);
  assert.match(confirmed.responseText, /Total: ₹290\.00/);
});

test('malformed model output falls back safely instead of inventing an intent', async () => {
  const [withMock] = await run(code.parse, {
    text: '{ this is not valid json',
    businessType: 'kirana',
    originalMessage: '2 kg toor dal',
    mockResult: {
      intent: 'create_order',
      businessType: 'kirana',
      confidence: 0.9,
      entities: { items: [{ productQuery: 'toor dal', quantity: 2, unit: 'kg' }] },
      items: [{ productQuery: 'toor dal', quantity: 2, unit: 'kg' }],
      providedInformation: [],
      missingInformation: []
    }
  });
  assert.equal(withMock.intent, 'create_order');
  assert.equal(withMock.extractedItems[0].productQuery, 'toor dal');

  const [withoutMock] = await run(code.parse, {
    text: 'not json at all',
    businessType: 'kirana',
    originalMessage: 'hello'
  });
  assert.equal(withoutMock.intent, 'unknown');
  assert.equal(withoutMock.confidence, 0);
  assert.ok(withoutMock.missingInformation.includes('parse_error'));
  assert.equal(withoutMock.text, 'hello');
});

test('switching business by bare word never shows the global menu again', async () => {
  const runtime = createRuntime();
  await turn(runtime, 'gym');
  const switched = await turn(runtime, 'kirana');
  assert.match(switched.responseText, /Kirana Store/);
  assert.doesNotMatch(switched.responseText, /Please choose the business/);

  const order = await turn(runtime, 'one soap');
  assert.match(order.responseText, /soap/i);
  assert.equal(conversation(runtime).businessType, 'kirana');
});

test('a live gym reply with empty entities is backfilled from the deterministic result', async () => {
  const mockResult = {
    schemaVersion: 2,
    businessType: 'gym',
    intent: 'provide_name',
    confidence: 0.9,
    language: 'en',
    entities: {
      customerName: 'Ravi',
      customerPhone: null,
      membershipPlan: 'Monthly Plan',
      membershipDuration: 'month',
      preferredStartDate: null,
      preferredWorkoutTiming: null,
      wantsPersonalTrainer: false,
      wantsTrial: false,
      items: [],
      cartOperations: [],
      measurements: { customTailoring: false }
    },
    items: [],
    providedInformation: ['customerName'],
    missingInformation: [],
    conversationStage: 'collecting_details',
    requiresConfirmation: false,
    responseStrategy: 'collect_membership_details'
  };

  const [u] = await run(code.parse, {
    text: JSON.stringify({
      schemaVersion: 2,
      businessType: 'gym',
      intent: 'membership_registration',
      confidence: 0.95,
      language: 'en',
      entities: {},
      providedInformation: [],
      missingInformation: [],
      conversationStage: 'collecting_details',
      requiresConfirmation: false,
      responseStrategy: 'acknowledge_name'
    }),
    mock: false,
    businessType: 'gym',
    originalMessage: 'my name is Ravi',
    conversationState: 'COLLECTING_NAME',
    entities: { membershipPlan: 'Monthly Plan' },
    extractedItems: [],
    mockResult
  });

  assert.equal(u.understandingSource, 'live');
  assert.equal(u.entities.customerName, 'Ravi');
  assert.equal(u.entities.membershipPlan, 'Monthly Plan');
  assert.ok(u.deterministicBackfill.includes('customerName'));
  // Gym text such as "my name is Ravi" must never become a cart line.
  assert.equal(u.extractedItems.length, 0);
});

test('a live clothing reply with empty entities keeps the custom item and measurements', async () => {
  const customItem = {
    productQuery: 'custom kurti',
    quantity: null,
    unit: 'piece',
    size: 'M',
    colour: 'Blue',
    customTailoring: true
  };
  const mockResult = {
    schemaVersion: 2,
    businessType: 'clothing',
    intent: 'provide_measurement',
    confidence: 0.9,
    language: 'en',
    entities: {
      items: [customItem],
      cartOperations: [],
      measurements: { unit: 'inches', customTailoring: true }
    },
    items: [customItem],
    providedInformation: ['products', 'size', 'colour'],
    missingInformation: [],
    conversationStage: 'collecting_details',
    requiresConfirmation: false,
    responseStrategy: 'collect_measurements'
  };

  const [u] = await run(code.parse, {
    text: JSON.stringify({
      schemaVersion: 2,
      businessType: 'clothing',
      intent: 'create_order',
      confidence: 0.95,
      language: 'en',
      entities: {}
    }),
    mock: false,
    businessType: 'clothing',
    originalMessage: 'custom kurti size M in blue',
    conversationState: 'IDLE',
    entities: {},
    extractedItems: [],
    mockResult
  });

  assert.equal(u.extractedItems.length, 1);
  assert.equal(u.extractedItems[0].productQuery, 'custom kurti');
  assert.equal(u.extractedItems[0].size, 'M');
  assert.equal(u.extractedItems[0].colour, 'Blue');
  assert.equal(u.extractedItems[0].customTailoring, true);
  assert.equal(u.measurements.customTailoring, true);
  assert.ok(u.missingInformation.includes('measurements.chestBust'));
  assert.ok(u.deterministicBackfill.includes('items'));
});

test('a live cart correction updates the existing line and deterministic operations fill a gap', async () => {
  const existing = [{ productQuery: 'toor dal', quantity: 2, unit: 'kg' }];

  const [liveOps] = await run(code.parse, {
    text: JSON.stringify({
      schemaVersion: 2,
      businessType: 'kirana',
      intent: 'create_order',
      confidence: 0.9,
      language: 'en',
      entities: {
        cartOperations: [{ type: 'set_quantity', productQuery: 'toor dal', quantity: 5, unit: 'kg' }]
      }
    }),
    mock: false,
    businessType: 'kirana',
    originalMessage: 'make toor dal 5 kg',
    entities: { items: existing },
    extractedItems: existing,
    mockResult: {
      intent: 'create_order',
      businessType: 'kirana',
      confidence: 0.9,
      entities: { items: [], cartOperations: [] },
      items: []
    }
  });

  assert.equal(liveOps.extractedItems.length, 1);
  assert.equal(liveOps.extractedItems[0].quantity, 5);

  const [backfilledOps] = await run(code.parse, {
    text: JSON.stringify({
      schemaVersion: 2,
      businessType: 'kirana',
      intent: 'create_order',
      confidence: 0.9,
      language: 'en',
      entities: {}
    }),
    mock: false,
    businessType: 'kirana',
    originalMessage: 'make toor dal 5 kg',
    entities: { items: existing },
    extractedItems: existing,
    mockResult: {
      intent: 'create_order',
      businessType: 'kirana',
      confidence: 0.9,
      entities: {
        items: [],
        cartOperations: [{ type: 'set_quantity', productQuery: 'toor dal', quantity: 5, unit: 'kg' }]
      },
      items: []
    }
  });

  assert.equal(backfilledOps.extractedItems.length, 1);
  assert.equal(backfilledOps.extractedItems[0].quantity, 5);
  assert.ok(backfilledOps.deterministicBackfill.includes('cartOperations'));
});

test('a live unknown intent falls back to a confident deterministic intent', async () => {
  const item = { productQuery: 'toor dal', quantity: 2, unit: 'kg' };

  const [u] = await run(code.parse, {
    text: JSON.stringify({
      schemaVersion: 2,
      businessType: 'kirana',
      intent: 'unknown',
      confidence: 0.2,
      language: 'en',
      entities: {}
    }),
    mock: false,
    businessType: 'kirana',
    originalMessage: '2 kg toor dal',
    mockResult: {
      intent: 'create_order',
      businessType: 'kirana',
      confidence: 0.9,
      language: 'en',
      entities: { items: [item], cartOperations: [], measurements: { customTailoring: false } },
      items: [item],
      providedInformation: [],
      missingInformation: [],
      conversationStage: 'collecting_details',
      requiresConfirmation: false,
      responseStrategy: 'order_details'
    }
  });

  assert.equal(u.intent, 'create_order');
  assert.equal(u.extractedItems[0].productQuery, 'toor dal');
  assert.ok(u.deterministicBackfill.includes('intent'));
});
