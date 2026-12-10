export const isMac = /Mac/i.test(navigator.userAgent);
export const isWindows = /Windows/i.test(navigator.userAgent);

export const platformClass = isMac ? "mac" : isWindows ? "windows" : "linux";

/** Shortcut label for display: ⌘T on macOS, Ctrl+Shift+T elsewhere. */
export function shortcut(key: string, { shift = false } = {}): string {
  if (isMac) return `${shift ? "⇧" : ""}⌘${key}`;
  return `Ctrl+Shift+${key}`;
}
