import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULT_PORT, mcpArgs, resolvePort } from '../lib/flags.mjs';

test('default port is 9333, non-standard: generic malware scans 9222', () => {
  assert.equal(resolvePort({}), 9333);
  assert.equal(DEFAULT_PORT, 9333);
});

test('port from the environment, validated', () => {
  assert.equal(resolvePort({ CHROME_AGENT_MCP_PORT: '9333' }), 9333);
  assert.throws(() => resolvePort({ CHROME_AGENT_MCP_PORT: 'x' }));
  assert.throws(() => resolvePort({ CHROME_AGENT_MCP_PORT: '70000' }));
});

test('attaches to loopback, never launches a browser', () => {
  const args = mcpArgs({ port: 9222, home: '/Users/x' });
  assert.ok(args.includes('--browserUrl=http://127.0.0.1:9222'));
  assert.ok(!args.some((a) => a.startsWith('--autoConnect')), 'autoConnect asks Allow on every connection');
  assert.ok(!args.some((a) => a.startsWith('--headless') || a.startsWith('--isolated')));
});

test('the code-enforced rules are always there', () => {
  const args = mcpArgs({ home: '/Users/x' });
  for (const flag of ['--backgroundNewPages', '--pageIdRouting', '--redactNetworkHeaders', '--usageStatistics=false', '--performanceCrux=false']) {
    assert.ok(args.includes(flag), flag);
  }
  assert.ok(args.includes('--filesystemRoot=/Users/x/Downloads'));
  assert.ok(args.includes('--filesystemRoot=/Users/x/dev'));
});

test('caller arguments come last, so they win', () => {
  const args = mcpArgs({ home: '/Users/x', rest: ['--slim'] });
  assert.equal(args.at(-1), '--slim');
});
