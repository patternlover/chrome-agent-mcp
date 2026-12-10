import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GROUP_COLOR, groupTitle, newPageRequest, newPageTargets, responseTo, sessionLabel, wakeCandidates, withWarning } from '../lib/groups.mjs';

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

test('every group gets Dia\'s default color, grey', () => {
  assert.equal(GROUP_COLOR, 'grey');
});

test('the new tab is the page target that was not there before', () => {
  const before = [{ id: 'A', type: 'page' }, { id: 'W', type: 'worker' }];
  const after = [...before, { id: 'B', type: 'page' }, { id: 'F', type: 'iframe' }];
  assert.deepEqual(newPageTargets(before, after).map((t) => t.id), ['B']);
});

test('the worker is woken on the new tab first, then on every other tab in turn', () => {
  const tabs = [
    { targetId: 'T1', url: 'https://web.telegram.org/k/' }, // Dia refuses the action here
    { targetId: 'T2', url: 'dia://extensions' },
    { targetId: 'T3', url: 'https://data-hub.storeis.tech/tables' },
    { targetId: 'T4', url: 'https://www.rossignol.com/us-en/x.html' },
  ];
  assert.deepEqual(wakeCandidates(tabs, ['https://www.rossignol.com/us-en/x.html']).map((t) => t.targetId), ['T4', 'T1', 'T3', 'T2']);
  // no preference: every http(s) tab before the rest, not only the first one
  assert.deepEqual(wakeCandidates(tabs).map((t) => t.targetId), ['T1', 'T3', 'T4', 'T2']);
  assert.deepEqual(wakeCandidates([]), []);
});

test('a tab left out of the group is reported in the new_page response', () => {
  const line = JSON.stringify({ jsonrpc: '2.0', id: 5, result: { content: [{ type: 'text', text: '## Pages' }] } });
  const m = JSON.parse(withWarning(line, 'WARNING: not grouped'));
  assert.equal(m.id, 5);
  assert.deepEqual(m.result.content.map((c) => c.text), ['## Pages', 'WARNING: not grouped']);
  assert.equal(withWarning('noise', 'x'), 'noise');
  const err = JSON.stringify({ id: 5, error: { message: 'boom' } });
  assert.equal(withWarning(err, 'x'), err);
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
