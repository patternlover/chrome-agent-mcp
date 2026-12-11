// Keeps Dia running with its debug port. Pure parts (parsing, the decision) are exported for
// the tests; the side effects live in bin/chrome-agent-mcp.

export const DIA_BUNDLE = 'company.thebrowser.dia';
export const DIA_BINARY = '/Applications/Dia.app/Contents/MacOS/Dia';
/** A Dia younger than this was just opened (Dock, link, login, self-update): safe to relaunch. */
export const YOUNG_SECONDS = 90;

/** `ps` elapsed time ([[dd-]hh:]mm:ss) in seconds. */
export function etimeSeconds(etime) {
  const text = String(etime).trim();
  const [days, clock] = text.includes('-') ? text.split('-') : ['0', text];
  const parts = clock.split(':').map(Number);
  while (parts.length < 3) parts.unshift(0);
  const [h, m, s] = parts;
  if ([h, m, s, Number(days)].some((n) => Number.isNaN(n))) throw new Error(`bad etime: ${etime}`);
  return Number(days) * 86400 + h * 3600 + m * 60 + s;
}

/**
 * The main Dia process from `ps -axo pid=,etime=,command=` output: the binary itself, not a
 * helper (helpers live under Frameworks/…/Helpers and never carry the port flag).
 */
export function findDia(psOutput) {
  for (const line of String(psOutput).split('\n')) {
    const match = line.trim().match(/^(\d+)\s+(\S+)\s+(.*)$/);
    if (!match) continue;
    const [, pid, etime, command] = match;
    if (command !== DIA_BINARY && !command.startsWith(`${DIA_BINARY} `)) continue;
    return { pid: Number(pid), seconds: etimeSeconds(etime), command };
  }
  return null;
}

export function hasPortFlag(command, port) {
  return command.split(/\s+/).includes(`--remote-debugging-port=${port}`);
}

/**
 * What the watcher does on one tick.
 * - no Dia: nothing (the watcher never opens the browser by itself);
 * - Dia with the flag: nothing;
 * - Dia without the flag, young, not yet tried for this pid: relaunch it with the flag;
 * - Dia without the flag and older: leave it alone, a window in use is never pulled away.
 */
export function decide({ dia, port, triedPids = new Set(), force = false }) {
  if (!dia) return { action: 'none', reason: 'Dia is not running' };
  if (hasPortFlag(dia.command, port)) return { action: 'none', reason: `Dia already has port ${port}` };
  if (force) return { action: 'relaunch', reason: 'forced' };
  if (triedPids.has(dia.pid)) return { action: 'none', reason: `already tried pid ${dia.pid}` };
  if (dia.seconds > YOUNG_SECONDS) {
    return { action: 'warn', reason: `Dia (pid ${dia.pid}) runs without port ${port} for ${dia.seconds}s: run "chrome-agent-mcp dia --now"` };
  }
  return { action: 'relaunch', reason: `young Dia (${dia.seconds}s) without port ${port}` };
}

/**
 * What `chrome-agent-mcp open <link>` (the Dia Link handler) does before opening the link:
 * - Dia with the port: just open;
 * - Dia closed: start it with the port, then open;
 * - Dia without the port: relaunch it with the port, then open (the link would otherwise land
 *   in a Dia the agent cannot see, which is what Edoardo asked never to happen).
 */
export function openPlan({ dia, port }) {
  if (!dia) return 'start';
  return hasPortFlag(dia.command, port) ? 'open' : 'relaunch';
}

/** Seconds between two watcher ticks: a Dia opened from the Dock gets the port within this. */
export const WATCH_SECONDS = 2;

/** `open` arguments for the relaunch; `-g` keeps it behind unless Dia was in front. */
export function openArgs({ port, wasFront }) {
  return [...(wasFront ? [] : ['-g']), '-b', DIA_BUNDLE, '--args', `--remote-debugging-port=${port}`];
}

/** The launchd job: the watcher loop, started at login and restarted if it dies. */
export function launchdPlist({ label, node, bin, logFile }) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${esc(label)}</string>
  <key>ProgramArguments</key>
  <array><string>${esc(node)}</string><string>${esc(bin)}</string><string>dia-watch</string><string>--loop</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>${esc(logFile)}</string>
  <key>StandardErrorPath</key><string>${esc(logFile)}</string>
</dict>
</plist>
`;
}
