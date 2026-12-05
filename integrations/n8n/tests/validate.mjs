#!/usr/bin/env node
/*
  BUSINESSOS — n8n workflow validation

  Checks the JSON actually imported into n8n:
  - every file parses
  - node IDs and node names are unique per workflow
  - every connection points at an existing node
  - every static Execute Workflow reference resolves to a workflow in this folder
  - Code nodes use jsCode, IF nodes use the current condition schema
  - no WhatsApp/Meta sender remains (the legacy workflow ID whatsapp-response-sender
    is intentionally kept so workflows 05-10 and 12 keep resolving)
  - Telegram identity fields are present in the inbound chain and the sender
*/

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const workflowDir = path.join(here, '..', 'workflows');
const LEGACY_SENDER_ID = 'whatsapp-response-sender';
const errors = [];

function fail(file, message) {
  errors.push(`${file}: ${message}`);
}

const files = fs.readdirSync(workflowDir).filter((f) => f.endsWith('.json')).sort();
if (files.length === 0) fail('workflows', 'no workflow JSON files found');

const workflows = [];
for (const file of files) {
  let wf;
  try {
    wf = JSON.parse(fs.readFileSync(path.join(workflowDir, file), 'utf8'));
  } catch (e) {
    fail(file, `invalid JSON: ${e.message}`);
    continue;
  }
  workflows.push({ file, wf });
}

const ids = new Set();
for (const { file, wf } of workflows) {
  if (!wf.id) fail(file, 'missing workflow id');
  if (ids.has(wf.id)) fail(file, `duplicate workflow id ${wf.id}`);
  ids.add(wf.id);
}

for (const { file, wf } of workflows) {
  const names = new Set();
  const nodeIds = new Set();

  for (const node of wf.nodes || []) {
    if (!node.id) fail(file, `node without id (${node.name})`);
    if (nodeIds.has(node.id)) fail(file, `duplicate node id ${node.id}`);
    nodeIds.add(node.id);

    if (!node.name) fail(file, `node ${node.id} without name`);
    if (names.has(node.name)) fail(file, `duplicate node name ${node.name}`);
    names.add(node.name);

    if (!node.type) fail(file, `node ${node.name} without type`);
    if (typeof node.typeVersion !== 'number') fail(file, `node ${node.name} has no numeric typeVersion`);

    if (node.type === 'n8n-nodes-base.code') {
      if (typeof node.parameters?.jsCode !== 'string') fail(file, `Code node ${node.name} is missing jsCode`);
      if ('functionCode' in (node.parameters || {})) fail(file, `Code node ${node.name} still uses functionCode`);
    }
    if (node.type === 'n8n-nodes-base.if' && !node.parameters?.conditions?.conditions) {
      fail(file, `IF node ${node.name} does not use the current conditions schema`);
    }
    if (node.type === 'n8n-nodes-base.executeWorkflow') {
      const value = node.parameters?.workflowId?.value;
      if (typeof value !== 'string' || value.length === 0) {
        fail(file, `Execute Workflow node ${node.name} has no workflowId`);
      } else if (!value.startsWith('=') && !ids.has(value)) {
        fail(file, `Execute Workflow node ${node.name} references missing workflow "${value}"`);
      }
      if (node.parameters?.source !== 'database') {
        fail(file, `Execute Workflow node ${node.name} should use the database source`);
      }
    }
  }

  for (const [from, connection] of Object.entries(wf.connections || {})) {
    if (!names.has(from)) fail(file, `connection from unknown node "${from}"`);
    for (const output of connection.main || []) {
      for (const link of output || []) {
        if (!names.has(link.node)) fail(file, `connection ${from} -> unknown node "${link.node}"`);
      }
    }
  }

  const raw = JSON.stringify(wf).split(LEGACY_SENDER_ID).join('LEGACY_SENDER_ID');
  if (/whatsapp/i.test(raw)) fail(file, 'WhatsApp reference remains');
  if (/graph\.facebook|phone_number_id|businessPhoneNumberId|WHATSAPP_|META_/i.test(raw)) fail(file, 'Meta/WhatsApp API reference remains');
  // Phone is an optional customer-provided contact field, never the chat
  // identity. It is read by the resolver, the central understanding step and
  // the gym lead workflow only.
  if (/customerPhone/.test(raw) && !['03-', '04-', '09-'].some((prefix) => file.startsWith(prefix))) {
    fail(file, 'customerPhone used outside the optional phone passthrough, NLU and gym lead field');
  }
  if (/\bmsg\.from\b|\bmsg\.businessPhoneNumberId\b/.test(raw)) fail(file, 'WhatsApp customer identity remains');
}

function workflowByFilePrefix(prefix) {
  return workflows.find(({ file }) => file.startsWith(prefix));
}

const inbound = workflowByFilePrefix('01-');
const normalizer = workflowByFilePrefix('02-');
const resolver = workflowByFilePrefix('03-');
const sender = workflowByFilePrefix('11-');

const nodeText = (entry, id) => {
  const node = entry?.wf.nodes.find((n) => n.id === id);
  return node ? JSON.stringify(node.parameters) : '';
};

if (!inbound?.wf.nodes.some((n) => n.type === 'n8n-nodes-base.telegramTrigger')) fail('01', 'no Telegram Trigger node');
for (const field of ['chatId', 'telegramUserId', 'updateId', 'providerMessageId', 'businessSlug', 'rawPayload']) {
  if (!nodeText(inbound, 'normalize-message').includes(field)) fail('01', `inbound event is missing ${field}`);
}
for (const field of ['providerMessageId', 'chatId', 'telegramUserId', 'messageType']) {
  if (!nodeText(normalizer, 'normalize-and-dedup').includes(field)) fail('02', `validation is missing ${field}`);
}
for (const field of ['chatId', 'customerChannelId', 'conversationKey', 'selectedSlug']) {
  if (!nodeText(resolver, 'resolve-business-customer').includes(field)) fail('03', `resolver is missing ${field}`);
}
if (!sender?.wf.nodes.some((n) => n.type === 'n8n-nodes-base.telegram' && n.parameters?.operation === 'sendMessage')) {
  fail('11', 'no Telegram Send Message node');
}
for (const field of ['chatId', 'responseText']) {
  if (!nodeText(sender, 'send-response').includes(field)) fail('11', `sender preparation is missing ${field}`);
}
for (const field of ['businessId', 'customerChannelId', 'telegramMessageId', 'conversationStatePatch']) {
  if (!nodeText(sender, 'capture-telegram-response').includes(field)) fail('11', `sender is missing ${field}`);
}
if (!sender?.wf.nodes.some((n) => n.id === 'update-conversation-state' && n.type === 'n8n-nodes-base.executeWorkflow')) {
  fail('11', 'conversation state is not persisted after a successful send');
}

if (errors.length > 0) {
  console.error('Workflow validation failed:');
  for (const error of errors) console.error(' - ' + error);
  process.exit(1);
}

console.log(`Workflow validation passed: ${workflows.length} workflows, ${workflows.reduce((n, { wf }) => n + wf.nodes.length, 0)} nodes.`);
