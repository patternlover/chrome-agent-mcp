// pi tab groups. CDP has no tab-group command, so the wrapper (bin/chrome-agent-mcp):
//   1. wakes this service worker with Extensions.triggerAction on the agent's tab,
//   2. attaches to it and calls piGroup / piCollapse with Runtime.evaluate.
// chrome.debugger.getTargets() maps a CDP targetId to a tab id; it lists targets without
// attaching to any, so no "debugging" banner appears. No page content is read.

const COLORS = new Set(['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange']);

// Registered so that triggerAction starts the worker; the work comes through piGroup.
chrome.action.onClicked.addListener(() => {});

async function tabIdOf(targetId) {
  for (let i = 0; i < 20; i++) {
    const hit = (await chrome.debugger.getTargets()).find((t) => t.id === targetId && typeof t.tabId === 'number');
    if (hit) return hit.tabId;
    await new Promise((r) => setTimeout(r, 150));
  }
  return null;
}

async function intoGroup(tabId, title, color) {
  const tab = await chrome.tabs.get(tabId);
  const [existing] = await chrome.tabGroups.query({ title, windowId: tab.windowId });
  const already = existing ? tab.groupId === existing.id : false;
  const groupId = already ? existing.id : await chrome.tabs.group(existing ? { tabIds: [tabId], groupId: existing.id } : { tabIds: [tabId] });
  await chrome.tabGroups.update(groupId, { title, collapsed: false, ...(COLORS.has(color) ? { color } : {}) });
  return { groupId, already };
}

/** Put the tab of a CDP page target into the group with that title (created if missing). */
globalThis.piGroup = async (targetId, title, color) => {
  const tabId = await tabIdOf(targetId);
  if (tabId === null) return { ok: false, error: `no tab for target ${targetId}` };
  const { groupId, already } = await intoGroup(tabId, title, color);
  const born = born_.get(tabId);
  return { ok: true, tabId, groupId, already, bornInGroupMs: born ?? null };
};

// Grouping at birth. CDP's Target.createTarget (what new_page uses) has no group option and
// tabs.create has no groupId, so the tab cannot be born inside a group. The nearest thing: the
// wrapper arms this worker just before new_page, and the tab is grouped in tabs.onCreated, while it
// is still a blank background tab, before the page URL starts loading.
let armed = null; // { title, color, until }
const born_ = new Map(); // tabId -> ms from creation to grouped

/** The next blank background tab created within `ms` goes into the group with that title. */
globalThis.piArm = (title, color, ms = 5000) => {
  armed = { title, color, until: Date.now() + ms };
  return { ok: true };
};

chrome.tabs.onCreated.addListener(async (tab) => {
  const a = armed;
  if (!a || Date.now() > a.until) return;
  const url = tab.pendingUrl || tab.url || '';
  if (tab.active || (url && url !== 'about:blank')) return; // not the agent's background blank tab
  armed = null;
  const t0 = performance.now();
  try {
    await intoGroup(tab.id, a.title, a.color);
    const now = await chrome.tabs.get(tab.id);
    born_.set(tab.id, { ms: Math.round(performance.now() - t0), urlWhenGrouped: now.pendingUrl || now.url || '' });
  } catch {
    /* piGroup after new_page still groups it */
  }
});

/** Collapse every group with that title (the session ended; the tabs stay). */
globalThis.piCollapse = async (title) => {
  const groups = await chrome.tabGroups.query({ title });
  for (const g of groups) await chrome.tabGroups.update(g.id, { collapsed: true });
  return { ok: true, collapsed: groups.length };
};
