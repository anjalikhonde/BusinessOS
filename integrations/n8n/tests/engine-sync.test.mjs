/*
  BUSINESSOS — engine source / workflow JSON consistency

  The engine/ files are the readable sources. n8n imports the JSON, so the same
  code must be embedded there. This test fails when someone edits one side and
  forgets the other. Run `npm run engine:sync` to update the workflows.
*/

import test from 'node:test';
import assert from 'node:assert/strict';
import { manifest, readEngine, readWorkflow } from '../sync-engine.mjs';

test('every workflow Code node matches its engine source', () => {
  for (const entry of manifest) {
    const { workflow } = readWorkflow(entry.workflow);
    const node = workflow.nodes.find((n) => n.id === entry.nodeId);
    assert.ok(node, `${entry.nodeId} missing from workflow ${entry.workflow}`);
    assert.equal(
      node.parameters.jsCode,
      readEngine(entry.file),
      `${entry.workflow}${entry.nodeId} is out of sync with engine/${entry.file}`
    );
  }
});
