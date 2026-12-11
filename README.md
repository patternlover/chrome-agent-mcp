# chrome-agent-mcp

Agents in **the browser you are using** — Dia on macOS — with no consent dialog, no focus theft
and one set of rules. It is one package with three parts:

| part | what it does |
| --- | --- |
| the MCP server (`chrome-agent-mcp`, no arguments) | Google's [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp), pinned, attached to Dia's debug port with the flags in `lib/flags.mjs`, behind a guard (`lib/guard.mjs`) |
| the watcher (`launchd`, every 2 s) and `Dia Link` (default browser) | keeps Dia started with `--remote-debugging-port=9333` |
| the skill (`skills/dia-browser`) | the rules an agent follows when it acts in the human's browser |
| the extension (`extension/`, optional) | puts each session's tabs into a tab group `[pi] <herdr tab name>`, collapsed when the session ends |

Verified on macOS 26.5, Dia 1.60.1 (Chromium 158), chrome-devtools-mcp 1.16.0, 2026-12-10.

## Why this shape

Three ways exist to let an agent into a Chromium browser you are logged into. Measured on Dia:

| way | result |
| --- | --- |
| `dia://inspect` toggle + `--autoConnect` | works, but "Allow remote debugging?" on **every** connection, by design (Google closed the request to remember the choice as not planned, chrome-devtools-mcp #825) |
| an extension relaying `chrome.debugger` (the previous cdp-bridge) | no dialog, but Puppeteer and Playwright stall on it: they enable domains on every tab and parked tabs never answer |
| **`--remote-debugging-port` on Dia** | no dialog, every tab, Puppeteer native. Google Chrome ignores the flag on its default profile since 136; Dia does not |

And the version matters: with chrome-devtools-mcp 1.10.1 (the one pi-browser-use 0.12 bundles)
every other connection to a 36-tab Dia hung for 60 s; 1.16.0 answered 16 out of 16 in ~270 ms.

## Install

```bash
git clone https://github.com/patternlover/chrome-agent-mcp ~/dev/chrome-agent-mcp
cd ~/dev/chrome-agent-mcp && npm install
node bin/chrome-agent-mcp install
chrome-agent-mcp status
```

`install` writes `~/Library/LaunchAgents/com.edoardo.chrome-agent-mcp.plist` and loads it,
adds `"browser"` to `~/.pi/agent/mcp.json`, and links the skill into `~/.pi/agent/skills`.
`uninstall` removes the three. Then quit Dia once (or wait for its next start): the watcher
relaunches it with the port and the tabs come back.

## How the watcher decides

Every 2 seconds, in one process launchd keeps alive from login:

- Dia not running: nothing. The watcher never opens the browser by itself.
- Dia running with the port: nothing. Dia's own restarts (update, *Restart*) keep the flag.
- Dia **younger than 90 s** without the port (opened from the Dock, a link, at login): quit it
  with `SIGTERM` (Chromium's graceful quit: the session is saved) and reopen it with the port,
  behind the current app unless Dia was in front. Once per process.
- Dia older than 90 s without the port: only a line in the log. A window in use is never pulled
  away; `chrome-agent-mcp dia --now` does it on request.
- Two relaunches in five minutes that did not keep the port: stop and log.

Measured: Dia opened without the flag came back with the port in 9 s, tabs restored, the
frontmost app unchanged.

## Tabs come back, all of them

Dia's own session restore has lost tabs (53 before a restart, 36 after, 2026-12-11), so the
watcher keeps a copy and reopens what is missing.

- The source is **Dia's AppleScript model** (`Dia.sdef`: windows, profiles, tabs with a stable
  `id`, `URL`, `isPinned`), read in one bulk call (0.3 s). Not the debug port: the port lists
  only loaded tabs, so pinned and sleeping tabs look missing there. Measured 2026-12-11: a
  restore based on the port reopened ten pinned tabs as duplicates and put a Work tab in
  Personal.
- Tabs belong to a profile, not to a window (two Work windows list the same tabs). Every 10 s
  the watcher saves them per profile in `~/.local/state/chrome-agent-mcp/tabs-snapshot.json`.
- When a new Dia process appears it waits for Dia's restore to settle, then, per profile,
  reopens the tabs whose id **and** URL are both gone, at the end of a window of that profile
  (`make new tab`, Dia stays behind). Pinned tabs are never reopened. A profile with no window
  open is skipped and logged, never moved to another profile. List in `tabs-reopened-<ts>.txt`.
- Inside `tell application "Dia"` the word `tab` is Dia's tab class: the field separator is
  `character id 9`, set outside the block.

## The relaunch

- A Dia killed while it is still starting can come back by itself without the flag, before
  the watcher's `open`, and `open --args` on a running Dia only activates it. The relaunch reads
  the running Dia after every step and quits one without the flag too (3 attempts). Measured
  2026-12-11: `Dia came back by itself (pid …) without port 9333: quitting it too`, then the
  port in 4 s, 95 of 95 tabs, same ids.
- The anti-loop brake counts only **failed** relaunches (3 in 5 minutes). Counting the good
  ones stopped a fourth relaunch during a test and left Dia without the port.

## Dock and links: one Dia, its own icon

macOS cannot add a flag to an app opened from the Dock or from a link, so `chrome-agent-mcp dock`
sets things up like this (measured 2026-12-11):

- The Dock holds the real `/Applications/Dia.app`: one icon, the same that shows Dia running.
  A launcher pinned instead (tried on 2026-12-11) always adds a second icon while Dia runs,
  because the Dock groups by app. Dia opened from the Dock while closed starts without the port
  and the watcher relaunches it within ~2 s (tabs restored).
- `~/Applications/Dia Link.app` is the default browser: an applet with no window, menu bar or Dock icon, for
  `http`, `https` and HTML files. Dia with the port: the link goes straight to it. Dia closed: it
  starts Dia with the port, waits for it, then opens the link. Dia without the port (any age):
  it relaunches Dia with the port first, so a link never lands in a Dia the agent cannot see.
- Setting the default browser may show a macOS confirmation once. Dia itself may then suggest
  becoming the default again: answering yes undoes this, links would skip the port.

## Tab groups per session

CDP has no tab-group command (the whole protocol Dia exposes has none), so this part is an
extension, loaded once by hand: `dia://extensions` -> Developer mode -> *Load unpacked* ->
`extension/`. Without it everything else works and tabs are simply not grouped.

After every successful `new_page` the wrapper finds the new page target, wakes the extension's
service worker with `Extensions.triggerAction` (on a tab target; the action does nothing) and
calls `piGroup(targetId, title, color)` in it with `Runtime.evaluate`. The worker maps the CDP
target to a tab with `chrome.debugger.getTargets()` — a listing, no attach, so no debugging
banner — and groups it. The title is `[pi] ` + the herdr tab label of the session (the folder
name outside herdr), the color always grey, Dia's default. When pi closes the session's stdin the
wrapper calls `piCollapse(title)`: the tabs stay, the group folds.

**Collapsed at the end of every turn.** The MCP server sees only the end of the session, not
the end of a turn, so `chrome-agent-mcp collapse` does the same `piCollapse` on demand (same
title, computed from the same `HERDR_TAB_ID`/cwd). Pi runs it from the extension
`dia-tab-group` of ambient-harness at `agent_settled`, only in turns that called
`mcp__browser__*`; the next `new_page` expands the group again. The agent must not close its
own tabs at the end: Chromium deletes a group when its last tab closes, which is how the group
kept disappearing (2026-12-11: a session closed its two tabs at the end, the group was gone).

**Grouped at birth (0.3.0).** No API creates a tab inside a group: CDP has no group option and
`chrome.tabs.create` rejects `groupId` ("Unexpected property: 'groupId'", measured in Dia
2026-12-10; a tab opened next to, or from, a grouped tab is not added to the group either). So
just before forwarding `new_page` the wrapper calls `piArm(title, color)` in the extension, and its
`tabs.onCreated` listener groups the next *blank background* tab (the one `new_page` creates, before
it navigates). A tab Edoardo opens himself is active, so it is never taken. Measured on Dia
(Chromium 159), three runs: grouped 48-53 ms after creation, every time while the tab was still
`about:blank`. If the arm misses, `piGroup` after the response groups the tab as before.
After changing `extension/`, reload it (dia://extensions, or `chrome.runtime.reload()` in its worker).

Dia refuses `Extensions.triggerAction` on some tabs ("No action found for the provided extension
id", measured 2026-12-10 on a Telegram and a Bitwarden tab), so the wrapper tries the tab of the
new page first and then every other tab in turn. The `new_page` response is held until the tab is
grouped; if grouping fails, a `WARNING: the tab is NOT in this session's group` line is appended to
it, so the agent sees it instead of the error going only to stderr.

Measured on Dia (Chromium 159), 2026-12-10: two new pages went into `[pi] dia_browser_unify`
and the group was collapsed when the session ended. `Extensions.setStorageItems`
answered "Extension not found" for an unpacked extension, which is why the channel is
triggerAction + evaluate and not storage. No icon: the tab-group API has title and color only.

## What the code enforces

- New tabs open in the background (`--backgroundNewPages`) and, with the extension, in the
  session's tab group.
- `select_page` with `bringToFront: true` is rewritten to `false` before it reaches the server:
  on macOS `Page.bringToFront` activates the whole app.
- Every page tool needs a `pageId` (`--pageIdRouting`), so parallel sessions do not share a
  current tab.
- The connection is loopback only; network headers are redacted; no usage statistics, no CrUX.
- Uploads only from `~/Downloads`, `~/dev` and the temp dir.
- Screenshots as JPEG, at most 1600 px wide.

Judgement rules (which tab, what needs the human's OK) are in `skills/dia-browser/SKILL.md`.

## The risk you accept

With the port open, **any local process** can drive Dia without asking: that is the price of no
dialog. The port listens on `127.0.0.1` only, so nothing outside the Mac reaches it. Undo with
`chrome-agent-mcp uninstall` and a Dia restart.

## Commands

| command | what it does |
| --- | --- |
| `chrome-agent-mcp` | the MCP server (stdio) |
| `chrome-agent-mcp status` | port, Dia and its flag, watcher, MCP registration |
| `chrome-agent-mcp dia --now` | relaunch Dia with the port now |
| `chrome-agent-mcp dia-watch [--loop]` | one watcher tick; `--loop` is what launchd runs |
| `chrome-agent-mcp open [link…]` | what Dia Link runs: open the links in Dia, starting or relaunching it with the port first |
| `chrome-agent-mcp dock` | the real Dia.app in the Dock (in place of Dia Link or the old `Dia Debug`), `Dia Link.app` built and set as default browser |
| `chrome-agent-mcp install` / `uninstall` | watcher, MCP entry, skill link |

Log: `~/Library/Logs/chrome-agent-mcp.log`. Port: `CHROME_AGENT_MCP_PORT` (default 9333, not the usual 9222: generic malware scans that one).

From another machine the MCP travels over ssh like any stdio server:
`ssh mac /opt/homebrew/bin/node ~/dev/chrome-agent-mcp/bin/chrome-agent-mcp`.

## Tests

`npm test`: flags, the watcher's decision, the guard, the launchd job — no browser needed.

## History

0.1 was a Playwright MCP over a separate Chrome with two patches against focus theft. It is in
the git history; 0.2 replaces it with the shape above.
