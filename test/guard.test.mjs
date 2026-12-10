import assert from 'node:assert/strict';
import { test } from 'node:test';

import { guardLine } from '../lib/guard.mjs';

const call = (name, args) => JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name, arguments: args } });

test('select_page never brings Dia to the front', () => {
  const { line, changed } = guardLine(call('select_page', { pageId: 3, bringToFront: true }));
  assert.ok(changed);
  const sent = JSON.parse(line);
  assert.equal(sent.params.arguments.bringToFront, false);
  assert.equal(sent.params.arguments.pageId, 3);
  assert.equal(sent.id, 7);
});

test('everything else passes untouched, byte for byte', () => {
  for (const original of [
    call('select_page', { pageId: 3 }),
    call('select_page', { pageId: 3, bringToFront: false }),
    call('new_page', { url: 'https://example.com', bringToFront: true }),
    JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    'not json',
  ]) {
    assert.deepEqual(guardLine(original), { line: original, changed: false });
  }
});
