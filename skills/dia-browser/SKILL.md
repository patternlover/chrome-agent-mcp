---
name: dia-browser
description: Use whenever a task needs Edoardo's real browser, Dia — a page he is logged into, a tab he says he has open, GTM, GA4, Tag Assistant, Looker Studio, LibreChat admin, a client site where consent or tags are measured. The tools are mcp__browser__* (chrome-devtools-mcp on Dia's debug port). Also use it to pick between that and the headless browser_* tools.
---

# Dia, the browser Edoardo works in

One entity owns the agent-browser contract: the repo `~/dev/chrome-agent-mcp`. It runs Google's
`chrome-devtools-mcp` (pinned) attached to Dia's debug port `127.0.0.1:9333`, and a launchd
watcher keeps Dia started with that port. The Dock holds the real Dia.app; links from any app go
through `Dia Link.app`, the default browser, which starts or relaunches Dia with the port first. Verified on this Mac 2026-12-10 (Dia 1.60.1,
Chromium 158): no consent dialog, all tabs visible, new tabs stay in the background, the
window does not come forward.

What the code already guarantees, so you do not have to: new pages open in the background
(`--backgroundNewPages`) and go into this session's tab group, page tools need a `pageId` (`--pageIdRouting`), sensitive network
headers are redacted, uploads only from `~/Downloads`, `~/dev` and the temp dir.

## Which browser

- **Dia (`mcp__browser__*`)** for anything that needs Edoardo's sessions or his open tabs, and
  for every measurement on a client site (consent, tags, dataLayer, collect requests).
- **Headless `browser_*` (pi-browser-use)** only for anonymous checks and `localhost`
  screenshots. Never for consent or tag measurements: a `HeadlessChrome` user agent makes
  Usercentrics grant consent by itself. Never `browser_switch_mode` to `existing`: it targets
  Google Chrome's profile, not Dia.

## Tabs

1. `list_pages` first. When Edoardo says "ce l'ho aperto", act in **his** tab.
2. Otherwise open your own with `new_page` and keep working in it with `navigate_page`: one tab
   per site, never a copy per step.
3. Pass `pageId` on every call. Never close, reload or navigate a tab you did not open unless
   he asked for that tab. **Do not close your own tabs at the end**: they stay in the session's
   group so Edoardo can look at what you did, and closing the last one deletes the group. Close
   one only if it is a blank or duplicate you opened by mistake, or he asks.
4. The tabs you open are born in the tab group `[pi] <herdr tab name>` (by code, through the
   `pi tab groups` extension); at the end of every turn the group is collapsed, not closed
   (pi extension `dia-tab-group` runs `chrome-agent-mcp collapse`), and the next `new_page`
   opens it again.
   A tab in **another** `[pi] …` group belongs to another session: do not touch it.
   If a `new_page` response carries `WARNING: the tab is NOT in this session's group`, stop and
   tell Edoardo with the error text: do not keep working in an ungrouped tab without saying so.
5. Never bring a tab or the window to the front (`select_page` with `bringToFront`); if a page
   only works when visible, say so and ask.

## Actions that need his explicit OK, each time

- GTM **Submit/Publish**, saving a GA4 or admin setting, deleting anything.
- Sending a form, an email, a message, an order or a payment.
- Importing into a GTM workspace is fine when he asked for that import; publishing is not.
- Test events: never push a conversion event with a value; block the vendor domains before any
  synthetic event (vault note «Verificare un container GTM in browser»).

## Hands off

- Password manager tabs (`passwd.team`), cookies, tokens, `localStorage` of auth pages: do not
  read them, do not copy them into the chat.

## When it does not work

- `chrome-agent-mcp status`: port, Dia, watcher, MCP registration.
- Port closed and Dia running without the flag: `chrome-agent-mcp dia --now` relaunches Dia
  with the port. Tabs come back, but text he is typing in a page is lost: ask first, unless
  Dia was opened less than a minute ago.
- An "Allow remote debugging?" dialog means something used `--autoConnect`, not this setup.
- Watcher log: `~/Library/Logs/chrome-agent-mcp.log`.
