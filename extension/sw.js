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

/** Put the tab of a CDP page target into the group with that title (created if missing). */
globalThis.piGroup = async (targetId, title, color) => {
  const tabId = await tabIdOf(targetId);
  if (tabId === null) return { ok: false, error: `no tab for target ${targetId}` };
  const tab = await chrome.tabs.get(tabId);
  const [existing] = await chrome.tabGroups.query({ title, windowId: tab.windowId });
  const groupId = await chrome.tabs.group(existing ? { tabIds: [tabId], groupId: existing.id } : { tabIds: [tabId] });
  await chrome.tabGroups.update(groupId, { title, collapsed: false, ...(COLORS.has(color) ? { color } : {}) });
  return { ok: true, tabId, groupId };
};

/** Collapse every group with that title (the session ended; the tabs stay). */
globalThis.piCollapse = async (title) => {
  const groups = await chrome.tabGroups.query({ title });
  for (const g of groups) await chrome.tabGroups.update(g.id, { collapsed: true });
  return { ok: true, collapsed: groups.length };
};
