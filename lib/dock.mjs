// The Dock launcher: an applet with Dia's icon that opens Dia already carrying the debug port,
// so the watcher has nothing to relaunch. Pure parts here, side effects in bin/.
import { DIA_BINARY, DIA_BUNDLE } from './dia.mjs';

export const LAUNCHER_NAME = 'Dia Debug';

/**
 * Dia running: only bring it forward (never a surprise restart of a browser in use).
 * Dia closed: open it with the port.
 */
export function launcherScript(port) {
  const running = `/usr/bin/pgrep -qf '^${DIA_BINARY}( |$)'`;
  const shell = `${running} && exec /usr/bin/open -b ${DIA_BUNDLE}; exec /usr/bin/open -b ${DIA_BUNDLE} --args --remote-debugging-port=${port}`;
  return `on run\n\tdo shell script "${shell.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"\nend run\n`;
}

/** The Dock tile for an app bundle (persistent-apps entry), as a `defaults` XML dict. */
export function dockTileXml(appPath, label) {
  const url = `file://${encodeURI(appPath.endsWith('/') ? appPath : `${appPath}/`)}`;
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>${esc(url)}</string><key>_CFURLStringType</key><integer>15</integer></dict><key>file-label</key><string>${esc(label)}</string><key>file-type</key><integer>41</integer></dict><key>tile-type</key><string>file-tile</string></dict>`;
}
