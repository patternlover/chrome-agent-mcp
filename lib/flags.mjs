// The flags chrome-devtools-mcp runs with. One place, so every agent session gets the same
// browser rules from code instead of from a prompt.
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const DEFAULT_PORT = 9222;

export function resolvePort(env) {
  const raw = env.CHROME_AGENT_MCP_PORT;
  if (raw === undefined || raw === '') return DEFAULT_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`invalid CHROME_AGENT_MCP_PORT: ${raw}`);
  }
  return port;
}

/**
 * Arguments for chrome-devtools-mcp, attached to the browser the human is using.
 *
 * - `--browserUrl` on loopback: attach to Dia's debug port, never launch a browser of our own.
 *   The port flag is what makes Dia skip the "Allow remote debugging?" dialog; the
 *   `dia://inspect` toggle (`--autoConnect`) asks on every connection.
 * - `--backgroundNewPages`: a new tab never comes to the front, whatever the model asks.
 * - `--pageIdRouting`: page tools need an explicit pageId, so parallel sessions do not act on
 *   each other's selected tab.
 * - `--idleTimeout`: an idle session lets go of the browser.
 * - `--redactNetworkHeaders`, no usage statistics, no CrUX: nothing sensitive leaves the Mac.
 * - `--filesystemRoot`: uploads (a GTM container import) only from these folders.
 * - screenshots as JPEG, at most 1600 px wide: same reading, a fraction of the tokens.
 *
 * Extra arguments from the caller come last, so they win.
 */
export function mcpArgs({ port = DEFAULT_PORT, home, rest = [] }) {
  const roots = [join(home, 'Downloads'), join(home, 'dev'), tmpdir()];
  return [
    `--browserUrl=http://127.0.0.1:${port}`,
    '--backgroundNewPages',
    '--pageIdRouting',
    '--idleTimeout=15m',
    '--redactNetworkHeaders',
    '--usageStatistics=false',
    '--performanceCrux=false',
    ...roots.map((root) => `--filesystemRoot=${root}`),
    '--screenshotFormat=jpeg',
    '--screenshotQuality=80',
    '--screenshotMaxWidth=1600',
    ...rest,
  ];
}
