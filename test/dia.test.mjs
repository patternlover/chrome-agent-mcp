import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DIA_BINARY, decide, etimeSeconds, findDia, hasPortFlag, launchdPlist, openArgs, openPlan } from '../lib/dia.mjs';

test('etime in every ps format', () => {
  assert.equal(etimeSeconds('00:05'), 5);
  assert.equal(etimeSeconds('01:35'), 95);
  assert.equal(etimeSeconds('02:00:01'), 7201);
  assert.equal(etimeSeconds('1-00:00:00'), 86400);
  assert.throws(() => etimeSeconds('x:y'));
});

const PS = `
  901 01:00:00 /Applications/Dia.app/Contents/Frameworks/ArcCore.framework/Helpers/Browser Helper (Aperitif).app/Contents/MacOS/Browser Helper (Aperitif) --type=utility
  812    00:42 ${DIA_BINARY} --restart --restart
  700 03:00:00 /Applications/Arc.app/Contents/MacOS/Arc
`;

test('finds the main Dia process, not a helper', () => {
  assert.deepEqual(findDia(PS), { pid: 812, seconds: 42, command: `${DIA_BINARY} --restart --restart` });
  assert.equal(findDia('  700 03:00:00 /Applications/Arc.app/Contents/MacOS/Arc'), null);
  assert.equal(findDia(` 5 00:01 ${DIA_BINARY}`).pid, 5);
});

test('port flag is matched exactly', () => {
  assert.ok(hasPortFlag(`${DIA_BINARY} --remote-debugging-port=9222`, 9222));
  assert.ok(!hasPortFlag(`${DIA_BINARY} --remote-debugging-port=92220`, 9222));
  assert.ok(!hasPortFlag(DIA_BINARY, 9222));
});

const dia = (seconds, command = DIA_BINARY, pid = 10) => ({ pid, seconds, command });

test('never opens Dia by itself', () => {
  assert.equal(decide({ dia: null, port: 9222 }).action, 'none');
});

test('leaves a Dia that already has the port', () => {
  assert.equal(decide({ dia: dia(5, `${DIA_BINARY} --remote-debugging-port=9222`), port: 9222 }).action, 'none');
});

test('relaunches a young Dia without the port, once per pid', () => {
  assert.equal(decide({ dia: dia(30), port: 9222 }).action, 'relaunch');
  assert.equal(decide({ dia: dia(30), port: 9222, triedPids: new Set([10]) }).action, 'none');
});

test('never pulls away a Dia in use: older than 90 s only warns', () => {
  assert.equal(decide({ dia: dia(91), port: 9222 }).action, 'warn');
  assert.equal(decide({ dia: dia(91), port: 9222, force: true }).action, 'relaunch');
});

test('open keeps Dia behind unless it was in front', () => {
  assert.deepEqual(openArgs({ port: 9222, wasFront: false }), ['-g', '-b', 'company.thebrowser.dia', '--args', '--remote-debugging-port=9222']);
  assert.equal(openArgs({ port: 9222, wasFront: true })[0], '-b');
});

test('launchd job keeps the watcher loop alive', () => {
  const xml = launchdPlist({ label: 'l', node: '/n', bin: '/b', logFile: '/log' });
  assert.match(xml, /<string>dia-watch<\/string><string>--loop<\/string>/);
  assert.match(xml, /<key>RunAtLoad<\/key><true\/>/);
  assert.match(xml, /<key>KeepAlive<\/key><true\/>/);
  assert.doesNotMatch(xml, /StartInterval/);
});

test('a link never lands in a Dia without the port', () => {
  assert.equal(openPlan({ dia: null, port: 9333 }), 'start');
  assert.equal(openPlan({ dia: { pid: 1, seconds: 9999, command: `${DIA_BINARY} --remote-debugging-port=9333` }, port: 9333 }), 'open');
  assert.equal(openPlan({ dia: { pid: 1, seconds: 9999, command: DIA_BINARY }, port: 9333 }), 'relaunch');
  assert.equal(openPlan({ dia: { pid: 1, seconds: 5, command: `${DIA_BINARY} --remote-debugging-port=9222` }, port: 9333 }), 'relaunch');
});
