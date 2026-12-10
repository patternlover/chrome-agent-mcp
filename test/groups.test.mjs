import assert from 'node:assert/strict';
import { test } from 'node:test';

import { colorFor, groupTitle, newPageRequest, newPageTargets, responseTo, sessionLabel } from '../lib/groups.mjs';

const herdr = (label) => JSON.stringify({ result: { tab: { label, tab_id: 'w22:t1' } } });

test('the group is named after the herdr tab', () => {
  assert.equal(sessionLabel({ env: { HERDR_TAB_ID: 'w22:t1' }, cwd: '/Users/x/dev', herdrTab: herdr('dia_browser_unify') }), 'dia_browser_unify');
  assert.equal(groupTitle('dia_browser_unify'), '[pi] dia_browser_unify');
});

test('outside herdr, or with herdr unreadable, the folder name', () => {
  assert.equal(sessionLabel({ env: {}, cwd: '/Users/x/dev/work', herdrTab: '' }), 'work');
  assert.equal(sessionLabel({ env: { HERDR_TAB_ID: 'w1:t1' }, cwd: '/Users/x/dev/work', herdrTab: 'garbage' }), 'work');
  assert.equal(sessionLabel({ env: { HERDR_TAB_ID: 'w1:t1' }, cwd: '/Users/x/dev/work', herdrTab: herdr('  ') }), 'work');
});

test('same label, same color; only Chromium group colors', () => {
  assert.equal(colorFor('work'), colorFor('work'));
  const allowed = new Set(['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange']);
  for (const l of ['a', 'work', 'dia_browser_unify', 'GTM Dainese']) assert.ok(allowed.has(colorFor(l)));
});

test('the new tab is the page target that was not there before', () => {
  const before = [{ id: 'A', type: 'page' }, { id: 'W', type: 'worker' }];
  const after = [...before, { id: 'B', type: 'page' }, { id: 'F', type: 'iframe' }];
  assert.deepEqual(newPageTargets(before, after).map((t) => t.id), ['B']);
});

test('new_page requests and their responses are recognised', () => {
  const req = JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'new_page', arguments: { url: 'https://e.com' } } });
  assert.deepEqual(newPageRequest(req), { id: 5 });
  assert.equal(newPageRequest(JSON.stringify({ id: 6, method: 'tools/call', params: { name: 'list_pages' } })), null);
  assert.deepEqual(responseTo(JSON.stringify({ id: 5, result: { content: [] } }), 5), { ok: true });
  assert.deepEqual(responseTo(JSON.stringify({ id: 5, result: { isError: true } }), 5), { ok: false });
  assert.equal(responseTo(JSON.stringify({ id: 4, result: {} }), 5), null);
  assert.equal(responseTo('noise', 5), null);
});
