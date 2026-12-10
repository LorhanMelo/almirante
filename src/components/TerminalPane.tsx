import { useEffect, useRef } from "react";
import { Channel } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { api, type PtyEvent } from "../lib/api";
import { isMac } from "../lib/platform";
import { onColorSchemeChange, terminalFont, terminalTheme } from "../lib/terminalTheme";
import { fileLinkProvider, type FileTarget } from "../lib/fileLinks";

/** How long a hidden terminal must stay silent after printing before it counts as finished. */
const QUIET_MS = 3000;

export interface Shell {
  write: (data: string) => void;
  /** Whether a program other than the shell is running in the terminal. */
  busy: () => Promise<boolean>;
}

/** Running shells, by pane id, for actions from outside the pane: Stop, and the check before closing. */
export const shells = new Map<string, Shell>();

interface Props {
  paneId: string;
  cwd: string;
  /** Typed into the shell once it starts. */
  command?: string;
  visible: boolean;
  focused: boolean;
  onFocus: () => void;
  onTitle: (title: string) => void;
  /** The bell rang, or the program sent a notification (OSC 9 or OSC 777). */
  onBell: () => void;
  /** Output arrived while the pane was hidden, then stopped. */
  onActivity: () => void;
  /** A state the program reported through OSC 7501: `working`, `done`, `idle`… */
  onStatus: (state: string) => void;
  onOpenFile: (target: FileTarget) => void;
  onExit: () => void;
}

/**
 * One shell in one pane. The shell starts when the pane mounts and is killed
 * when it unmounts, so hiding a pane (another tab or project in front) keeps it
 * running while removing it ends it.
 */
export function TerminalPane(props: Props) {
  const { paneId, cwd, command, visible, focused } = props;
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const fit = useRef<FitAddon | null>(null);

  // The terminal is created once; callbacks change on every render, so read them through a ref.
  const callbacks = useRef(props);
  callbacks.current = props;

  useEffect(() => {
    const el = host.current!;
    const t = new Terminal({
      fontFamily: terminalFont,
      fontSize: 13,
      lineHeight: 1.25,
      cursorBlink: true,
      cursorStyle: "bar",
      scrollback: 10_000,
      allowProposedApi: true,
      macOptionIsMeta: false,
      theme: terminalTheme(),
    });
    const f = new FitAddon();
    t.loadAddon(f);
    // URLs open with the same modifier as file links, so a stray click on a lookalike
    // address in some program's output doesn't open it.
    const withModifier = (event: MouseEvent) => (isMac ? event.metaKey : event.ctrlKey);
    t.loadAddon(new WebLinksAddon((event, uri) => withModifier(event) && void openUrl(uri)));
    // Links a program prints with OSC 8: same rule, and through the opener rather than
    // xterm's default, which asks with a browser dialog and opens a webview window.
    // The hover shows where the link really goes, since its text can say anything.
    t.options.linkHandler = {
      activate: (event, uri) => withModifier(event) && void openUrl(uri),
      hover: (_event, uri) => el.setAttribute("title", `${uri}\n${isMac ? "⌘" : "Ctrl"}-click to open`),
      leave: () => el.removeAttribute("title"),
    };
    t.open(el);
    term.current = t;
    fit.current = f;

    const safeFit = () => {
      // A hidden pane measures 0×0; fitting it would shrink the shell to one column.
      if (el.clientWidth > 0 && el.clientHeight > 0) f.fit();
    };
    safeFit();

    let ptyId: number | null = null;
    let lastStatusReply = 0;
    let disposed = false;
    let quietTimer: ReturnType<typeof setTimeout> | undefined;

    const channel = new Channel<PtyEvent>();
    channel.onmessage = (event) => {
      if (event.type === "data") {
        t.write(event.data);
        if (!callbacks.current.visible) {
          clearTimeout(quietTimer);
          quietTimer = setTimeout(() => {
            if (!callbacks.current.visible) callbacks.current.onActivity();
          }, QUIET_MS);
        }
      } else callbacks.current.onExit();
    };

    api
      .ptySpawn(cwd, t.cols, t.rows, channel)
      .then((id) => {
        if (disposed) {
          void api.ptyKill(id);
          return;
        }
        ptyId = id;
        shells.set(paneId, { write: (data) => void api.ptyWrite(id, data), busy: () => api.ptyBusy(id) });
        if (command) void api.ptyWrite(id, `${command}\r`);
      })
      .catch((err) => t.write(`\r\n\x1b[31mCouldn't start a shell: ${err}\x1b[0m\r\n`));

    const subs = [
      t.onData((data) => ptyId !== null && void api.ptyWrite(ptyId, data)),
      t.onResize(({ cols, rows }) => ptyId !== null && void api.ptyResize(ptyId, cols, rows)),
      t.onTitleChange((title) => callbacks.current.onTitle(title)),
      t.onBell(() => callbacks.current.onBell()),
      // OSC 9 (iTerm2, and Claude Code with its iTerm2 notification channel) and
      // OSC 777 (from rxvt-unicode) carry a desktop notification. OSC 9;4 is a
      // progress report from Windows Terminal and ConEmu, not a notification.
      t.parser.registerOscHandler(9, (data) => {
        if (!data.startsWith("4;")) callbacks.current.onBell();
        return true;
      }),
      t.parser.registerOscHandler(777, (data) => {
        if (data.startsWith("notify;")) callbacks.current.onBell();
        return true;
      }),
      // OSC 7501, the Program Status Protocol. A program asks with `?` whether the terminal
      // shows its state; Claude Code reports nothing until the query is echoed back, then
      // sends `state=working`, `state=done` and so on, with more fields after a `:`.
      t.parser.registerOscHandler(7501, (data) => {
        if (data === "?") {
          // The reply goes into the shell's input. A program asks once when it starts,
          // so one reply a second is plenty, and printed text full of queries can't
          // flood the input with them.
          const now = Date.now();
          if (ptyId !== null && now - lastStatusReply > 1000) {
            lastStatusReply = now;
            void api.ptyWrite(ptyId, "\x1b]7501;?\x07");
          }
        } else {
          const state = /^state=([\w-]+)/.exec(data)?.[1];
          if (state) callbacks.current.onStatus(state);
        }
        return true;
      }),
      t.registerLinkProvider(
        fileLinkProvider(
          t,
          (path) => api.resolveFile(cwd, path),
          (target) => callbacks.current.onOpenFile(target),
          (hint) => (hint ? el.setAttribute("title", hint) : el.removeAttribute("title")),
        ),
      ),
    ];

    // Copy and paste: macOS gets them from the Edit menu (⌘C, ⌘V). Elsewhere Ctrl+C
    // must stay the interrupt key, so they sit on Ctrl+Shift+C and Ctrl+Shift+V,
    // as in Windows Terminal.
    if (!isMac) {
      t.attachCustomKeyEventHandler((e) => {
        if (e.type !== "keydown" || !e.ctrlKey || !e.shiftKey) return true;
        const key = e.key.toLowerCase();
        if (key === "c") {
          const text = t.getSelection();
          if (text) void navigator.clipboard.writeText(text);
          return false;
        }
        if (key === "v") {
          void navigator.clipboard.readText().then((text) => t.paste(text));
          return false;
        }
        return true;
      });
    }

    const onFocusIn = () => callbacks.current.onFocus();
    el.addEventListener("focusin", onFocusIn);

    const resize = new ResizeObserver(() => safeFit());
    resize.observe(el);
    const stopTheme = onColorSchemeChange(() => (t.options.theme = terminalTheme()));

    return () => {
      disposed = true;
      clearTimeout(quietTimer);
      shells.delete(paneId);
      subs.forEach((s) => s.dispose());
      el.removeEventListener("focusin", onFocusIn);
      resize.disconnect();
      stopTheme();
      if (ptyId !== null) void api.ptyKill(ptyId);
      t.dispose();
      term.current = null;
    };
    // paneId, cwd and command only matter at start; a pane never changes them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!visible) return;
    // The pane was display:none until now, so its size is only known from the next frame.
    const frame = requestAnimationFrame(() => {
      const el = host.current;
      if (el && el.clientWidth > 0) fit.current?.fit();
      if (focused) term.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [visible, focused]);

  return <div className="terminal-host" ref={host} />;
}
