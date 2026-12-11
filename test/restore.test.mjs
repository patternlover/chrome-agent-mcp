import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

import { DUMP_SCRIPT, isRestorable, parseDump, planRestore, reopenScript, settled, tabCount } from '../lib/restore.mjs';

const DUMP = [
  'W\tWP\tPersonal',
  'T\t1\tp-wa\thttps://web.whatsapp.com/',
  'T\t0\tp-reddit\thttps://www.reddit.com/r/x/',
  'T\t0\tp-new\tmissing value',
  'W\tW1\tWork',
  'T\t1\tw-ai\thttps://conversational.storeis.tech/c/new',
  'T\t0\tw-gtm\thttps://tagmanager.google.com/',
  'W\tW2\tWork',
  'T\t1\tw-ai\thttps://conversational.storeis.tech/c/new',
  'T\t0\tw-gtm\thttps://tagmanager.google.com/',
  '',
].join('\n');

test('the dump: tabs per profile, a tab shown by two windows of one profile counted once', () => {
  const d = parseDump(DUMP);
  assert.deepEqual(d.windows, [{ id: 'WP', profile: 'Personal' }, { id: 'W1', profile: 'Work' }, { id: 'W2', profile: 'Work' }]);
  assert.equal(d.profiles.Personal.length, 3);
  assert.equal(d.profiles.Work.length, 2);
  assert.equal(d.profiles.Personal[0].pinned, true);
  assert.equal(tabCount(d), 5);
});

test('only web pages are restorable', () => {
  assert.ok(isRestorable('https://a.com/'));
  assert.ok(!isRestorable('missing value'));
  assert.ok(!isRestorable('chrome://start-page/x'));
});

test('nothing reopens when Dia restored everything', () => {
  const d = parseDump(DUMP);
  assert.deepEqual(planRestore(d, d), { plan: [], skipped: [] });
});

test('a pinned tab is never reopened, even when the port could not see it', () => {
  const before = parseDump(DUMP);
  const now = parseDump(DUMP.replace('T\t1\tp-wa\thttps://web.whatsapp.com/\n', ''));
  assert.deepEqual(planRestore(before, now).plan, []);
});

test('a pinned tab that navigated is not duplicated (2026-12-11: Pi-hole /admin/ vs /admin/login)', () => {
  const before = parseDump('W\tWP\tPersonal\nT\t1\tp-ph\thttps://h:8443/admin/login\n');
  const now = parseDump('W\tWP\tPersonal\nT\t1\tp-ph\thttps://h:8443/admin/\n');
  assert.deepEqual(planRestore(before, now).plan, []);
});

test('a lost regular tab comes back in a window of its own profile', () => {
  const before = parseDump(DUMP);
  const now = parseDump(DUMP.replace('T\t0\tp-reddit\thttps://www.reddit.com/r/x/\n', ''));
  assert.deepEqual(planRestore(before, now).plan, [{ profile: 'Personal', window: 'WP', url: 'https://www.reddit.com/r/x/' }]);
});

test('a work tab never goes to the personal profile', () => {
  const before = parseDump(DUMP);
  const now = parseDump(DUMP.replaceAll('T\t0\tw-gtm\thttps://tagmanager.google.com/\n', ''));
  const { plan } = planRestore(before, now);
  assert.equal(plan.length, 1);
  assert.equal(plan[0].profile, 'Work');
  assert.ok(['W1', 'W2'].includes(plan[0].window));
});

test('same url still there under a new id: no duplicate', () => {
  const before = parseDump(DUMP);
  const now = parseDump(DUMP.replace('p-reddit', 'p-reddit-new-id'));
  assert.deepEqual(planRestore(before, now).plan, []);
});

test('a profile with no window open now is skipped and reported, not moved elsewhere', () => {
  const before = parseDump(DUMP);
  const now = parseDump('W\tW1\tWork\nT\t1\tw-ai\thttps://conversational.storeis.tech/c/new\nT\t0\tw-gtm\thttps://tagmanager.google.com/\n');
  const { plan, skipped } = planRestore(before, now);
  assert.deepEqual(plan, []);
  assert.deepEqual(skipped, [{ profile: 'Personal', url: 'https://www.reddit.com/r/x/' }]);
});

test('the AppleScripts compile', () => {
  const reopen = reopenScript([{ profile: 'Work', window: 'W"1', url: 'https://a/?q="x"\\y' }]);
  for (const src of [DUMP_SCRIPT, reopen]) execFileSync('osacompile', ['-o', '/dev/null', '-e', src]);
});

test('restore is settled when the tab count stops moving', () => {
  assert.equal(settled([-1, 5, 20]), false);
  assert.equal(settled([-1, 5, 95, 95, 95, 95]), true);
});

test('the dump script separates fields with a real tab, not the word "tab"', () => {
  assert.match(DUMP_SCRIPT, /set TB to character id 9\ntell application "Dia"/);
  assert.doesNotMatch(DUMP_SCRIPT, /& tab &/);
});
