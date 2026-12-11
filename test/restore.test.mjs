import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isRestorable, matchBy, missingTabs, planRestore, settled } from '../lib/restore.mjs';

const tab = (url, ctx, win, targetId) => ({ url, title: url, ctx, win, targetId });

test('only web pages are restored', () => {
  assert.ok(isRestorable('https://a.com/'));
  assert.ok(isRestorable('http://localhost:3000/'));
  assert.ok(!isRestorable('chrome://start-page/x'));
  assert.ok(!isRestorable('chrome-extension://id/popup.html'));
  assert.ok(!isRestorable('about:blank'));
});

test('missing tabs count duplicates and skip what Dia restored', () => {
  const before = [tab('https://a/'), tab('https://a/'), tab('https://b/'), tab('chrome://start-page/1')];
  const now = [tab('https://a/')];
  assert.deepEqual(missingTabs(before, now).map((t) => t.url), ['https://a/', 'https://b/']);
  assert.deepEqual(missingTabs(before, [...now, tab('https://a/'), tab('https://b/')]), []);
});

test('old window and profile ids map to the new ones through the surviving tabs', () => {
  const before = [tab('https://a/', 'P1', 1), tab('https://b/', 'P1', 1), tab('https://c/', 'P2', 2)];
  const now = [tab('https://a/', 'X', 10), tab('https://b/', 'X', 10), tab('https://c/', 'Y', 20)];
  assert.equal(matchBy(before, now, 'win').get(1), 10);
  assert.equal(matchBy(before, now, 'ctx').get('P2'), 'Y');
});

test('a missing tab reopens from a page of its own window, else its profile, else default', () => {
  const before = [
    tab('https://work/', 'W', 1),
    tab('https://lost-work/', 'W', 1),
    tab('https://home/', 'H', 2),
    tab('https://lost-home-window/', 'H', 3),
    tab('https://lost-unknown/', 'Z', 4),
  ];
  const now = [tab('https://work/', 'w', 100, 't-work'), tab('https://home/', 'h', 200, 't-home')];
  const plan = Object.fromEntries(planRestore(before, now).map((p) => [p.url, p]));
  assert.equal(plan['https://lost-work/'].via, 't-work');
  assert.equal(plan['https://lost-work/'].sameWindow, true);
  assert.deepEqual(plan['https://lost-work/'].vias, ['t-work']);
  assert.equal(plan['https://lost-home-window/'].via, 't-home'); // window 3 is gone: same profile
  assert.equal(plan['https://lost-home-window/'].sameWindow, false);
  assert.equal(plan['https://lost-unknown/'].via, null);
  assert.equal(Object.keys(plan).length, 3);
});

test('nothing to do when Dia restored everything', () => {
  const before = [tab('https://a/', 'W', 1)];
  assert.deepEqual(planRestore(before, [tab('https://a/', 'w', 9, 't')]), []);
});

test('restore is settled when the page count stops moving', () => {
  assert.equal(settled([1, 5, 20]), false);
  assert.equal(settled([1, 5, 20, 36, 36, 36]), false);
  assert.equal(settled([1, 5, 20, 36, 36, 36, 36]), true);
});
