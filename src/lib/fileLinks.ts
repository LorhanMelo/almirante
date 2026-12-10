import type { ILink, ILinkProvider, Terminal } from "@xterm/xterm";
import { isMac } from "./platform";

export interface FileTarget {
  file: string;
  line?: number;
  column?: number;
}

/**
 * A path with an extension, optionally followed by a position in one of the
 * forms compilers, test runners and stack traces print:
 *   src/app.ts:12:5   app.ts(12,5)   app.php on line 12   "app.py", line 12
 */
const FILE_PATTERN =
  /(?:[A-Za-z]:[\\/]|~\/|\.{1,2}[\\/]|[\\/])?(?:[\p{L}\p{N}_.@+-]+[\\/])*[\p{L}\p{N}_@+-][\p{L}\p{N}_.@+-]*\.[A-Za-z][A-Za-z0-9]{0,9}(?::(\d+)(?::(\d+))?|\((\d+)(?:,\s*(\d+))?\)|"?,? (?:on )?line (\d+))?/gu;

/** A match has to start a word: not inside a URL (`https://x/a.js`) or another token. */
function startsWord(text: string, index: number, match: string): boolean {
  if (index === 0) return true;
  const before = text[index - 1];
  if (/[\p{L}\p{N}_./\\-]/u.test(before)) return false;
  if (before === ":" && /^[\\/]/.test(match)) return false;
  return true;
}

export function findFileCandidates(text: string): Array<{ start: number; text: string; path: string; target: Omit<FileTarget, "file"> }> {
  const out = [];
  for (const m of text.matchAll(FILE_PATTERN)) {
    const index = m.index ?? 0;
    if (!startsWord(text, index, m[0])) continue;
    const line = Number(m[1] ?? m[3] ?? m[5]) || undefined;
    const column = Number(m[2] ?? m[4]) || undefined;
    // The position suffix is part of the link, so clicking `:12` opens line 12.
    const suffixStart = m[0].search(/(:\d|\(\d|"?,? (?:on )?line \d)/);
    const path = suffixStart > 0 ? m[0].slice(0, suffixStart) : m[0];
    out.push({ start: index, text: m[0], path, target: { line, column } });
  }
  return out;
}

/**
 * Makes file paths in a terminal clickable with ⌘ (Ctrl elsewhere), opening the
 * file in the user's editor at the printed line. Only paths that exist on disk
 * become links: `resolve` checks each one. Found files are cached per terminal;
 * misses are not, so a file created later becomes a link.
 */
export function fileLinkProvider(
  term: Terminal,
  resolve: (path: string) => Promise<string | null>,
  open: (target: FileTarget) => void,
  hint: (text: string | null) => void,
): ILinkProvider {
  const cache = new Map<string, Promise<string | null>>();
  const cachedResolve = (path: string) => {
    let hit = cache.get(path);
    if (!hit) {
      hit = resolve(path).catch(() => null);
      cache.set(path, hit);
      void hit.then((file) => file === null && cache.delete(path));
      if (cache.size > 2000) cache.delete(cache.keys().next().value!);
    }
    return hit;
  };

  return {
    provideLinks(y, callback) {
      const line = term.buffer.active.getLine(y - 1);
      if (!line) return callback(undefined);
      const text = line.translateToString(true);
      const candidates = findFileCandidates(text);
      if (candidates.length === 0) return callback(undefined);

      void Promise.all(candidates.map((c) => cachedResolve(c.path))).then((files) => {
        const links: ILink[] = [];
        candidates.forEach((c, i) => {
          const file = files[i];
          if (!file) return;
          links.push({
            text: c.text,
            range: { start: { x: c.start + 1, y }, end: { x: c.start + c.text.length, y } },
            decorations: { underline: true, pointerCursor: true },
            activate: (event) => {
              if (isMac ? event.metaKey : event.ctrlKey) open({ file, ...c.target });
            },
            hover: () => hint(`${isMac ? "⌘" : "Ctrl"}-click to open in your editor`),
            leave: () => hint(null),
          });
        });
        callback(links.length ? links : undefined);
      });
    },
  };
}
