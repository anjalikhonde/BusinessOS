#!/usr/bin/env node
/*
  BUSINESSOS — copy the readable engine sources into the n8n workflow JSON.

  n8n imports workflow JSON, so the jsCode that ships is embedded in each Code
  node. The files in engine/ are the editable source of truth; this script keeps
  the workflow files in sync. Run with:

    npm run engine:sync

  tests/engine-sync.test.mjs fails if the two drift apart.
*/

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const engineDir = path.join(here, 'engine');
const workflowDir = path.join(here, 'workflows');

export const manifest = [
  { workflow: '03-', nodeId: 'resolve-chat-identity', file: 'resolver-identity.js' },
  { workflow: '03-', nodeId: 'resolve-business-customer', file: 'resolver-business.js' },
  { workflow: '03-', nodeId: 'apply-conversation-state', file: 'apply-state.js' },
  { workflow: '04-', nodeId: 'build-gemini-prompt', file: 'understanding-context.js' },
  { workflow: '04-', nodeId: 'gemini-call', file: 'understanding-prepare.js' },
  { workflow: '04-', nodeId: 'parse-gemini-response', file: 'understanding-validate.js' },
  { workflow: '05-', nodeId: 'determine-route', file: 'router.js' },
  { workflow: '05-', nodeId: 'handle-direct-intent', file: 'router-direct.js' },
  { workflow: '06-', nodeId: 'process-kirana-order', file: 'module-dukaan.js' },
  { workflow: '06-', nodeId: 'handle-enquiry', file: 'dukaan-enquiry.js' },
  { workflow: '07-', nodeId: 'process-stationery-order', file: 'module-stationery.js' },
  { workflow: '07-', nodeId: 'handle-enquiry', file: 'stationery-enquiry.js' },
  { workflow: '08-', nodeId: 'process-clothing-order', file: 'module-clothing.js' },
  { workflow: '08-', nodeId: 'clarify-variants', file: 'clothing-clarify.js' },
  { workflow: '08-', nodeId: 'handle-enquiry', file: 'clothing-enquiry.js' },
  { workflow: '09-', nodeId: 'process-gym-enquiry', file: 'gym-enquiry.js' },
  { workflow: '10-', nodeId: 'handle-confirmation', file: 'confirmation.js' },
  { workflow: '11-', nodeId: 'capture-telegram-response', file: 'sender-capture.js' },
  { workflow: '13-', nodeId: 'conversation-state-store', file: 'state-store.js' }
];

export function workflowFile(prefix) {
  const file = fs.readdirSync(workflowDir).find((f) => f.startsWith(prefix) && f.endsWith('.json'));
  if (!file) throw new Error(`workflow ${prefix} not found`);
  return file;
}

export function readWorkflow(prefix) {
  const file = workflowFile(prefix);
  return { file, workflow: JSON.parse(fs.readFileSync(path.join(workflowDir, file), 'utf8')) };
}

export function readEngine(file) {
  return fs.readFileSync(path.join(engineDir, file), 'utf8');
}

function sync() {
  const loaded = new Map();
  for (const entry of manifest) {
    const code = readEngine(entry.file);
    if (!loaded.has(entry.workflow)) loaded.set(entry.workflow, readWorkflow(entry.workflow));
    const { workflow } = loaded.get(entry.workflow);
    const node = workflow.nodes.find((n) => n.id === entry.nodeId);
    if (!node) throw new Error(`node ${entry.nodeId} not found in workflow ${entry.workflow}`);
    node.parameters = { ...(node.parameters || {}), jsCode: code };
  }

  for (const [prefix, { file, workflow }] of loaded) {
    fs.writeFileSync(path.join(workflowDir, file), JSON.stringify(workflow, null, 2) + '\n');
    console.log(`updated ${file}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  sync();
}
