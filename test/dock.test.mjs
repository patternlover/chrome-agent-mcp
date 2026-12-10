import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

import { dockTileXml, launcherScript } from '../lib/dock.mjs';

test('launcher opens Dia with the port only when Dia is closed', () => {
  const script = launcherScript(9222);
  assert.match(script, /pgrep -qf '\^\/Applications\/Dia\.app\/Contents\/MacOS\/Dia\( \|\$\)'/);
  assert.match(script, /&& exec \/usr\/bin\/open -b company\.thebrowser\.dia;/);
  assert.match(script, /--args --remote-debugging-port=9222/);
});

test('the shell line inside the AppleScript is what the shell will run', () => {
  const inner = launcherScript(9222).match(/do shell script "(.*)"/)[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  // bash parses it: syntax check only, nothing runs
  execFileSync('/bin/bash', ['-n', '-c', inner]);
});

test('dock tile points at the app bundle, URL-encoded, with a trailing slash', () => {
  const xml = dockTileXml('/Users/x/Applications/Dia Debug.app', 'Dia Debug');
  assert.match(xml, /file:\/\/\/Users\/x\/Applications\/Dia%20Debug\.app\//);
  assert.match(xml, /<key>file-label<\/key><string>Dia Debug<\/string>/);
  assert.match(xml, /<string>file-tile<\/string>/);
});
