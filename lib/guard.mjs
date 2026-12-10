// Rules the code enforces on the MCP requests, before chrome-devtools-mcp sees them.
// MCP over stdio is one JSON-RPC message per line, so a line filter is enough.

/**
 * `select_page` with `bringToFront: true` sends Page.bringToFront, and on macOS that activates
 * Dia: the human's window jumps in front of what they are typing in. It is the only tool that
 * can do it (`--backgroundNewPages` covers new_page), so the flag is forced to false here.
 * Returns the line to forward and whether it was changed.
 */
export function guardLine(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return { line, changed: false };
  }
  const args = message?.params?.arguments;
  if (message?.method === 'tools/call' && message.params.name === 'select_page' && args?.bringToFront) {
    const safe = { ...message, params: { ...message.params, arguments: { ...args, bringToFront: false } } };
    return { line: JSON.stringify(safe), changed: true };
  }
  return { line, changed: false };
}
