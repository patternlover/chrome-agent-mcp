// Tab groups per agent session: pure helpers. The CDP side is in lib/cdp.mjs, the extension in
// extension/. CDP has no tab-group command, so the extension does the grouping.
import { basename } from 'node:path';

export const EXTENSION_NAME = 'pi tab groups';
const COLORS = ['blue', 'purple', 'cyan', 'green', 'orange', 'pink', 'red', 'yellow', 'grey'];

/** The herdr tab label of this session, else the folder it runs in. */
export function sessionLabel({ env, cwd, herdrTab }) {
  if (env.HERDR_TAB_ID && herdrTab) {
    try {
      const label = JSON.parse(herdrTab)?.result?.tab?.label;
      if (typeof label === 'string' && label.trim()) return label.trim();
    } catch {
      /* fall back */
    }
  }
  return basename(cwd) || 'session';
}

export const groupTitle = (label) => `[pi] ${label}`;

/** Same label, same color, every time: the human learns which color is which session. */
export function colorFor(label) {
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

/** Page targets present after a new_page and not before it: the tab this session just opened. */
export function newPageTargets(before, after) {
  const known = new Set(before.map((t) => t.id));
  return after.filter((t) => t.type === 'page' && !known.has(t.id));
}

/** The new_page call in an MCP request line, if it is one. */
export function newPageRequest(line) {
  try {
    const m = JSON.parse(line);
    if (m?.method === 'tools/call' && m.params?.name === 'new_page') return { id: m.id };
  } catch {
    /* not JSON */
  }
  return null;
}

/** The response to a given request id, if this stdout line is it, and whether it succeeded. */
export function responseTo(line, id) {
  try {
    const m = JSON.parse(line);
    if (m?.id === id && ('result' in m || 'error' in m)) return { ok: !m.error && !m.result?.isError };
  } catch {
    /* not JSON */
  }
  return null;
}
