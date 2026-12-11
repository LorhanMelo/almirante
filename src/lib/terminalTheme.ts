import type { ITheme } from "@xterm/xterm";

const light: ITheme = {
  background: "#ffffff",
  foreground: "#1d1d1f",
  cursor: "#1d1d1f",
  cursorAccent: "#ffffff",
  selectionBackground: "#b4d5fe",
  black: "#1d1d1f",
  red: "#c4281c",
  green: "#248a3d",
  yellow: "#a05a00",
  blue: "#0058d0",
  magenta: "#a240b0",
  cyan: "#0f7b8a",
  white: "#8e8e93",
  brightBlack: "#6e6e73",
  brightRed: "#e0352b",
  brightGreen: "#2fa84f",
  brightYellow: "#b86e00",
  brightBlue: "#0071e3",
  brightMagenta: "#bf5af2",
  brightCyan: "#1a98a8",
  brightWhite: "#3a3a3c",
};

const dark: ITheme = {
  background: "#1c1c1e",
  foreground: "#e5e5ea",
  cursor: "#e5e5ea",
  cursorAccent: "#1c1c1e",
  selectionBackground: "#3a4f6e",
  black: "#2c2c2e",
  red: "#ff6961",
  green: "#63d17a",
  yellow: "#ffcc4d",
  blue: "#5eadff",
  magenta: "#da8fff",
  cyan: "#6fd3e0",
  white: "#d1d1d6",
  brightBlack: "#7c7c80",
  brightRed: "#ff8a84",
  brightGreen: "#7fe394",
  brightYellow: "#ffd966",
  brightBlue: "#82c0ff",
  brightMagenta: "#e4a8ff",
  brightCyan: "#8fe3ee",
  brightWhite: "#ffffff",
};

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

export function terminalTheme(): ITheme {
  return darkQuery.matches ? dark : light;
}

/** Search highlights. The search addon only takes #RRGGBB, so each scheme gets its own opaque colours. */
export function searchDecorations() {
  return darkQuery.matches
    ? { matchBackground: "#5c4b12", matchOverviewRuler: "#ffd966", activeMatchBackground: "#b8860b", activeMatchColorOverviewRuler: "#ff9f0a" }
    : { matchBackground: "#fff1a8", matchOverviewRuler: "#c9a000", activeMatchBackground: "#ffc94d", activeMatchColorOverviewRuler: "#ff9500" };
}

export function onColorSchemeChange(listener: () => void): () => void {
  darkQuery.addEventListener("change", listener);
  return () => darkQuery.removeEventListener("change", listener);
}

/**
 * SF Mono and Menlo on macOS, Cascadia and Consolas on Windows. The Nerd Font
 * entries supply prompt glyphs (Powerlevel10k, Starship) when the user has them.
 */
export const defaultTerminalFont =
  '"SF Mono", "MesloLGS NF", "MesloLGS Nerd Font", Menlo, "Cascadia Mono", "Cascadia Code", Consolas, "DejaVu Sans Mono", monospace';

export const DEFAULT_FONT_SIZE = 13;
export const MIN_FONT_SIZE = 8;
export const MAX_FONT_SIZE = 32;

/** The user's font first, then the built-in list for any glyph it lacks. */
export function terminalFont(preferred?: string | null): string {
  // Quotes would end the font name early and let the rest of the text be read as more of the list.
  const name = preferred?.replace(/["'\\;]/g, "").trim();
  return name ? `"${name}", ${defaultTerminalFont}` : defaultTerminalFont;
}
