// How Dia gets opened with the debug port, without a second icon in the Dock.
// - The Dock holds the real /Applications/Dia.app (its icon, one tile).
// - "Dia Link.app" is an invisible URL handler, set as the default browser: a link opened from
//   the terminal or another app goes through it, and it starts Dia with the port when Dia is
//   closed. When Dia already has the port it only forwards the link.
// - Dia opened from the Dock while closed starts without the port: the watcher relaunches it.
// Pure parts here, side effects in bin/.
import { DIA_BINARY, DIA_BUNDLE } from './dia.mjs';

export const LINK_NAME = 'Dia Link';
export const LINK_BUNDLE_ID = 'com.patternlover.dia-link';
/** The old Dock launcher, replaced by the real Dia.app: removed by `chrome-agent-mcp dock`. */
export const OLD_LAUNCHER_NAME = 'Dia Debug';

const shq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const asq = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

/** pgrep -f pattern: the main Dia process carrying this port flag. */
export function diaWithPortPattern(port) {
  return `^${DIA_BINARY.replace(/\./g, '\\.')} .*--remote-debugging-port=${port}( |$)`;
}

/**
 * The shell line run by the handler, with the links as "$@".
 * Fast path: Dia already has the port, the links go straight to it. Otherwise the node command
 * `open` starts (or relaunches) Dia with the port, then opens the links: never a Dia without it.
 */
export function linkShellLine({ port, node, bin, logFile }) {
  return `/usr/bin/pgrep -qf ${shq(diaWithPortPattern(port))} && exec /usr/bin/open -b ${DIA_BUNDLE} "$@"; exec ${shq(node)} ${shq(bin)} open "$@" >>${shq(logFile)} 2>&1`;
}

/** The AppleScript of Dia Link.app: links (open location), files (open), a plain launch (run). */
export function linkScript(opts) {
  return `property shellLine : "${asq(linkShellLine(opts))}"

on open location theURL
\tdo shell script "/bin/sh -c " & quoted form of shellLine & " sh " & quoted form of theURL
end open location

on open theItems
\tset args to ""
\trepeat with f in theItems
\t\tset args to args & " " & quoted form of (POSIX path of f)
\tend repeat
\tdo shell script "/bin/sh -c " & quoted form of shellLine & " sh" & args
end open

on run
\tdo shell script "/bin/sh -c " & quoted form of shellLine & " sh"
end run
`;
}

/**
 * PlistBuddy commands that turn the compiled applet into a background URL handler with Dia's
 * icon. Without deleting CFBundleIconName the asset catalog wins and the Dock shows the script icon.
 */
export function linkPlistCommands() {
  return [
    `Add :CFBundleIdentifier string ${LINK_BUNDLE_ID}`,
    'Delete :CFBundleIconName',
    'Add :LSUIElement bool true',
    'Add :CFBundleURLTypes array',
    'Add :CFBundleURLTypes:0 dict',
    'Add :CFBundleURLTypes:0:CFBundleURLName string Web site URL',
    'Add :CFBundleURLTypes:0:CFBundleURLSchemes array',
    'Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string http',
    'Add :CFBundleURLTypes:0:CFBundleURLSchemes:1 string https',
    'Delete :CFBundleDocumentTypes', // osacompile declares every file type for an `on open` handler
    'Add :CFBundleDocumentTypes array',
    'Add :CFBundleDocumentTypes:0 dict',
    'Add :CFBundleDocumentTypes:0:CFBundleTypeName string HTML document',
    'Add :CFBundleDocumentTypes:0:CFBundleTypeRole string Viewer',
    'Add :CFBundleDocumentTypes:0:LSItemContentTypes array',
    'Add :CFBundleDocumentTypes:0:LSItemContentTypes:0 string public.html',
    'Add :CFBundleDocumentTypes:0:LSItemContentTypes:1 string public.xhtml',
  ];
}

/**
 * Swift run once: ask macOS to make the handler the default browser (macOS may show a dialog).
 * One request for http only: macOS moves https (and html) with it, while two requests in
 * parallel failed on 2026-12-11 ("The file couldn't be opened") and left Dia as default.
 */
export function defaultBrowserSwift(appPath) {
  return `import AppKit
let url = URL(fileURLWithPath: ${JSON.stringify(appPath)})
var done = false
NSWorkspace.shared.setDefaultApplication(at: url, toOpenURLsWithScheme: "http") { error in
  print("default browser: \\(error.map { "\\($0.localizedDescription)" } ?? "ok")")
  DispatchQueue.main.async { done = true }
}
while !done { RunLoop.main.run(until: Date().addingTimeInterval(0.1)) }
`;
}

/** The Dock tile for an app bundle (persistent-apps entry), as a `defaults` XML dict. */
export function dockTileXml(appPath, label) {
  const url = `file://${encodeURI(appPath.endsWith('/') ? appPath : `${appPath}/`)}`;
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>${esc(url)}</string><key>_CFURLStringType</key><integer>15</integer></dict><key>file-label</key><string>${esc(label)}</string><key>file-type</key><integer>41</integer></dict><key>tile-type</key><string>file-tile</string></dict>`;
}

/** The file:// URL the Dock stores for an app bundle. */
export function dockUrl(appPath) {
  return `file://${encodeURI(appPath.endsWith('/') ? appPath : `${appPath}/`)}`;
}
