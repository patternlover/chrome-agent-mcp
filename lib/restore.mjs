// Dia's own session restore loses tabs (53 before a restart, 36 after, 2026-12-11). The watcher
// keeps a snapshot of Dia's tabs and, when a new Dia process appears, reopens what is missing.
//
// The source is Dia's AppleScript model, not the debug port: the port lists only the tabs that
// are loaded, so a pinned tab or a sleeping one looks "missing" there while it is in the sidebar
// (measured 2026-12-11: reopening from the port's view duplicated ten pinned tabs). AppleScript
// gives every tab with its stable id (kept across restarts), its pinned flag and its profile.
// Tabs belong to a profile, not to a window: two windows of one profile list the same tabs.
// Pure parts here; osascript runs in bin/.

/**
 * One osascript call, every window and tab in bulk (one tab at a time took 19 s, this 0.3 s).
 * The separator is set outside the tell block: inside it `tab` is Dia's tab class, not a tab.
 */
export const DUMP_SCRIPT = `set out to ""
set TB to character id 9
tell application "Dia"
	repeat with w in windows
		set out to out & "W" & TB & (id of w) & TB & (name of active profile of w) & linefeed
		set {ids, urls, pins} to {id, URL, isPinned} of tabs of w
		repeat with i from 1 to count of ids
			set p to "0"
			if item i of pins then set p to "1"
			set out to out & "T" & TB & p & TB & (item i of ids) & TB & (item i of urls) & linefeed
		end repeat
	end repeat
end tell
return out`;

/** Only web pages come back: new tabs, start pages and settings are Dia's business. */
export const isRestorable = (url) => /^https?:\/\//.test(String(url));

/**
 * The dump as { windows: [{ id, profile }], profiles: { name: [{ id, url, pinned }] } }.
 * A tab listed by two windows of the same profile is counted once.
 */
export function parseDump(text) {
  const windows = [];
  const profiles = {};
  const seen = new Set();
  let profile = null;
  for (const line of String(text).split('\n')) {
    const f = line.split('\t');
    if (f[0] === 'W' && f.length >= 3) {
      profile = f.slice(2).join('\t');
      windows.push({ id: f[1], profile });
      profiles[profile] ??= [];
    } else if (f[0] === 'T' && f.length >= 4 && profile !== null) {
      const key = `${profile}\u0000${f[2]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      profiles[profile].push({ id: f[2], url: f.slice(3).join('\t'), pinned: f[1] === '1' });
    }
  }
  return { windows, profiles };
}

/**
 * What to reopen: per profile, the tabs of `before` whose id AND url are both gone from that
 * profile now (a pinned tab is never reopened, it is Dia's; the url check keeps a duplicate out
 * even if ids changed). Each goes to a window of its own profile; a profile with no window open
 * now is skipped and reported.
 */
export function planRestore(before, now) {
  const plan = [];
  const skipped = [];
  for (const [profile, tabs] of Object.entries(before.profiles ?? {})) {
    const nowTabs = now.profiles?.[profile] ?? [];
    const ids = new Set(nowTabs.map((t) => t.id));
    const urls = new Set(nowTabs.map((t) => t.url));
    const missing = tabs.filter((t) => !t.pinned && isRestorable(t.url) && !ids.has(t.id) && !urls.has(t.url));
    if (!missing.length) continue;
    const win = now.windows?.find((w) => w.profile === profile);
    if (!win) {
      skipped.push(...missing.map((t) => ({ profile, url: t.url })));
      continue;
    }
    // Two missing tabs on the same url come back as two, as they were.
    plan.push(...missing.map((t) => ({ profile, window: win.id, url: t.url })));
  }
  return { plan, skipped };
}

/** AppleScript that opens the planned tabs at the end of their windows, in the background. */
export function reopenScript(plan) {
  const q = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  const lines = plan.map((p) => `\t\ttry\n\t\t\tmake new tab at end of tabs of window id ${q(p.window)} with properties {URL:${q(p.url)}}\n\t\t\tset n to n + 1\n\t\tend try`);
  return `set n to 0\ntell application "Dia"\n${lines.join('\n')}\nend tell\nreturn n`;
}

/** Total number of tabs in a parsed dump. */
export const tabCount = (dump) => Object.values(dump.profiles ?? {}).reduce((n, t) => n + t.length, 0);

/** The count is the same for `need` reads in a row: Dia finished restoring. */
export function settled(counts, need = 4) {
  if (counts.length < need) return false;
  const tail = counts.slice(-need);
  return tail.every((n) => n === tail[0]);
}
