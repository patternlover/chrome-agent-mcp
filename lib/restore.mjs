// Dia's own session restore is not complete (53 tabs before a restart, 36 or 38 after, measured
// 2026-12-10 and 2026-12-11). The watcher keeps a snapshot of the tabs and, when a new Dia
// process appears, reopens what is missing, in the same profile and window when it can.
// Pure parts here; the CDP calls are in lib/cdp.mjs, the loop in bin/.
//
// A tab is { url, title, ctx, win, targetId }: ctx is the CDP browserContextId (one per Dia
// profile), win the window id. Both change at every launch, so old -> new is matched by the tabs
// that survived the restart.

/** Only web pages come back: start pages, settings and extension pages are Dia's business. */
export const isRestorable = (url) => /^https?:\/\//.test(String(url));

/** Tabs of `before` that `now` does not have, counting duplicates (two tabs on one URL). */
export function missingTabs(before, now) {
  const left = new Map();
  for (const t of now) left.set(t.url, (left.get(t.url) ?? 0) + 1);
  const missing = [];
  for (const t of before) {
    if (!isRestorable(t.url)) continue;
    const n = left.get(t.url) ?? 0;
    if (n > 0) left.set(t.url, n - 1);
    else missing.push(t);
  }
  return missing;
}

/** old value of `key` -> new value, by majority over the tabs whose URL is in both lists. */
export function matchBy(before, now, key) {
  const nowByUrl = new Map();
  for (const t of now) if (t[key] != null) (nowByUrl.get(t.url) ?? nowByUrl.set(t.url, []).get(t.url)).push(t[key]);
  const votes = new Map();
  for (const t of before) {
    if (t[key] == null) continue;
    for (const v of nowByUrl.get(t.url) ?? []) {
      const m = votes.get(t[key]) ?? votes.set(t[key], new Map()).get(t[key]);
      m.set(v, (m.get(v) ?? 0) + 1);
    }
  }
  const out = new Map();
  for (const [old, m] of votes) out.set(old, [...m].sort((a, b) => b[1] - a[1])[0][0]);
  return out;
}

/**
 * What to reopen and from where. `via` is the targetId of a web page now open in the old tab's
 * window (or at least its profile): window.open from there puts the tab in that window and
 * profile. `via: null` means no such page: CDP opens it in the default profile.
 */
export function planRestore(before, now) {
  const wins = matchBy(before, now, 'win');
  const ctxs = matchBy(before, now, 'ctx');
  const sources = now.filter((t) => isRestorable(t.url) && t.targetId);
  return missingTabs(before, now).map((t) => {
    const win = wins.get(t.win);
    const ctx = ctxs.get(t.ctx);
    // Candidates in order: pages of the same window, then of the same profile. A page can fail to
    // answer (a Miro board did, 2026-12-11), so the next one is tried before the default profile.
    const inWin = win != null ? sources.filter((s) => s.win === win) : [];
    const inCtx = ctx != null ? sources.filter((s) => s.ctx === ctx && !inWin.includes(s)) : [];
    const vias = [...inWin, ...inCtx].slice(0, 5).map((s) => s.targetId);
    return { url: t.url, title: t.title ?? '', via: vias[0] ?? null, vias, sameWindow: inWin.length > 0 };
  });
}

/** The page count is the same for `need` reads in a row: Dia finished restoring. */
export function settled(counts, need = 4) {
  if (counts.length < need) return false;
  const tail = counts.slice(-need);
  return tail.every((n) => n === tail[0]);
}
