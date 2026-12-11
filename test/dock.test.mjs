import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

import { DIA_BINARY } from '../lib/dia.mjs';
import { diaWithPortPattern, dockTileXml, dockUrl, linkPlistCommands, linkScript, linkShellLine } from '../lib/dock.mjs';

const OPTS = { port: 9333, node: '/opt/homebrew/bin/node', bin: "/Users/x/dev/it's/bin/chrome-agent-mcp", logFile: '/Users/x/Library/Logs/c.log' };

test('the pgrep pattern matches only the main Dia with this port', () => {
  const re = new RegExp(diaWithPortPattern(9333));
  assert.ok(re.test(`${DIA_BINARY} --remote-debugging-port=9333`));
  assert.ok(re.test(`${DIA_BINARY} --foo --remote-debugging-port=9333 --bar`));
  assert.ok(!re.test(`${DIA_BINARY} --remote-debugging-port=93334`));
  assert.ok(!re.test(`${DIA_BINARY}`));
  assert.ok(!re.test(`/Applications/Dia.app/Contents/Frameworks/X/Helper --remote-debugging-port=9333`));
});

test('the handler line: fast path to Dia with the port, else the node command', () => {
  const line = linkShellLine(OPTS);
  assert.match(line, /&& exec \/usr\/bin\/open -b company\.thebrowser\.dia "\$@";/);
  assert.match(line, /exec '\/opt\/homebrew\/bin\/node' .* open "\$@" >>/);
  execFileSync('/bin/bash', ['-n', '-c', line]); // syntax only, nothing runs
});

test('the handler line survives the AppleScript string', () => {
  const script = linkScript(OPTS);
  const inner = script.match(/property shellLine : "(.*)"/)[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  assert.equal(inner, linkShellLine(OPTS));
  assert.match(script, /on open location theURL/);
  assert.match(script, /on open theItems/);
  assert.match(script, /on run/);
});

test('the applet becomes an invisible http/https handler with the icns icon', () => {
  const cmds = linkPlistCommands();
  assert.ok(cmds.includes('Delete :CFBundleIconName'));
  assert.ok(cmds.includes('Add :LSUIElement bool true'));
  assert.ok(cmds.some((c) => c.endsWith('string https')));
  assert.ok(cmds.some((c) => c.endsWith('string public.html')));
});

test('dock tile points at the app bundle, URL-encoded, with a trailing slash', () => {
  const xml = dockTileXml('/Users/x/Applications/Dia Debug.app', 'Dia Debug');
  assert.match(xml, /file:\/\/\/Users\/x\/Applications\/Dia%20Debug\.app\//);
  assert.match(xml, /<key>file-label<\/key><string>Dia Debug<\/string>/);
  assert.match(xml, /<string>file-tile<\/string>/);
  assert.equal(dockUrl('/Applications/Dia.app'), 'file:///Applications/Dia.app/');
});
