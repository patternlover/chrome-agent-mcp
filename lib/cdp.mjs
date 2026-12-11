// Minimal CDP over the debug port, for what the wrapper does next to chrome-devtools-mcp:
// list targets, and hand requests to the tab-groups extension through its storage.
import { EXTENSION_NAME, wakeCandidates } from './groups.mjs';

export async function listTargets(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) });
  return res.ok ? res.json() : [];
}

async function withBrowser(port, fn) {
  const info = await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) })).json();
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('CDP unreachable')), { once: true });
  });
  let id = 0;
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const k = ++id;
      const timer = setTimeout(() => reject(new Error(`${method}: timeout`)), 5000);
      const onMessage = (event) => {
        const m = JSON.parse(String(event.data));
        if (m.id !== k) return;
        ws.removeEventListener('message', onMessage);
        clearTimeout(timer);
        if (m.error) reject(new Error(`${method}: ${m.error.message}`));
        else resolve(m.result);
      };
      ws.addEventListener('message', onMessage);
      ws.send(JSON.stringify({ id: k, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  try {
    return await fn(send);
  } finally {
    ws.close();
  }
}

/** The id of the tab-groups extension, or null when it is not loaded. */
export async function extensionId(port) {
  return withBrowser(port, async (send) => {
    const { extensions } = await send('Extensions.getExtensions');
    return extensions.find((e) => e.name === EXTENSION_NAME && e.enabled)?.id ?? null;
  });
}

/**
 * Calls a function of the tab-groups extension's service worker and returns its value.
 * An MV3 worker sleeps after 30 s idle: when it is not among the targets, Extensions.triggerAction
 * on a tab target starts it (its action listener does nothing). Dia refuses the action on some
 * tabs, so every candidate is tried in turn (wakeCandidates), the tab of `preferUrls` first.
 * Then attach and evaluate.
 */
export async function callExtension(port, { extId, expression, preferUrls = [] }) {
  return withBrowser(port, async (send) => {
    const swUrl = `chrome-extension://${extId}/`;
    const worker = async () =>
      (await send('Target.getTargets', { filter: [{ type: 'service_worker' }] })).targetInfos.find((t) => t.url.startsWith(swUrl));
    let sw = await worker();
    if (!sw) {
      const { targetInfos } = await send('Target.getTargets', { filter: [{ type: 'tab' }] });
      const candidates = wakeCandidates(targetInfos, preferUrls);
      if (!candidates.length) throw new Error('no tab target to wake the extension on');
      let woken = false;
      let lastError;
      for (const tab of candidates) {
        try {
          await send('Extensions.triggerAction', { id: extId, targetId: tab.targetId });
          woken = true;
          break;
        } catch (e) {
          lastError = e;
        }
      }
      if (!woken) throw new Error(`no tab accepted Extensions.triggerAction (${candidates.length} tried): ${lastError?.message}`);
      for (let i = 0; i < 30 && !sw; i++) {
        await new Promise((r) => setTimeout(r, 100));
        sw = await worker();
      }
      if (!sw) throw new Error('the extension service worker did not start');
    }
    const { sessionId } = await send('Target.attachToTarget', { targetId: sw.targetId, flatten: true });
    try {
      const { result, exceptionDetails } = await send(
        'Runtime.evaluate',
        { expression, awaitPromise: true, returnByValue: true },
        sessionId,
      );
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    } finally {
      await send('Target.detachFromTarget', { sessionId }).catch(() => {});
    }
  });
}

/** Every page with its profile (browserContextId) and window, for the restore snapshot. */
export async function pageTabs(port) {
  return withBrowser(port, async (send) => {
    const { targetInfos } = await send('Target.getTargets');
    const tabs = [];
    for (const t of targetInfos.filter((x) => x.type === 'page')) {
      let win = null;
      try {
        win = (await send('Browser.getWindowForTarget', { targetId: t.targetId })).windowId;
      } catch {
        /* closed meanwhile */
      }
      tabs.push({ url: t.url, title: t.title, ctx: t.browserContextId ?? null, win, targetId: t.targetId });
    }
    return tabs;
  });
}

/**
 * Reopen tabs. With `via` (a page in the right window and profile), window.open from that page
 * with a user gesture: CDP's Target.createTarget cannot address a Dia profile ("Failed to find
 * browser context"), the page can. Without `via`, Target.createTarget in the background.
 * A source page that does not answer: its tabs go to the default profile. Returns how many opened.
 */
export async function reopenTabs(port, plan) {
  return withBrowser(port, async (send) => {
    let opened = 0;
    const fallback = []; // no source page answered
    // Tabs that share their first candidate go together; on failure the rest move to the next one.
    const groups = new Map();
    for (const p of plan) {
      const key = (p.vias ?? (p.via ? [p.via] : [])).join(',');
      (groups.get(key) ?? groups.set(key, []).get(key)).push(p.url);
    }
    for (const [key, all] of groups) {
      let urls = all;
      for (const via of key ? key.split(',') : []) {
        if (!urls.length) break;
        let sessionId;
        let done = 0;
        try {
          ({ sessionId } = await send('Target.attachToTarget', { targetId: via, flatten: true }));
          for (const url of urls) {
            await send('Runtime.evaluate', { expression: `window.open(${JSON.stringify(url)}, '_blank', 'noopener'), true`, userGesture: true }, sessionId);
            done++;
            opened++;
          }
        } catch {
          /* this page did not answer: the next candidate */
        } finally {
          if (sessionId) await send('Target.detachFromTarget', { sessionId }).catch(() => {});
        }
        urls = urls.slice(done);
      }
      fallback.push(...urls);
    }
    for (const url of fallback) {
      try {
        await send('Target.createTarget', { url, background: true });
        opened++;
      } catch {
        /* next */
      }
    }
    return opened;
  });
}
