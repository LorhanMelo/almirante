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

export function onColorSchemeChange(listener: () => void): () => void {
  darkQuery.addEventListener("change", listener);
  return () => darkQuery.removeEventListener("change", listener);
}

/**
 * SF Mono and Menlo on macOS, Cascadia and Consolas on Windows. The Nerd Font
 * entries supply prompt glyphs (Powerlevel10k, Starship) when the user has them.
 */
export const terminalFont =
  '"SF Mono", "MesloLGS NF", "MesloLGS Nerd Font", Menlo, "Cascadia Mono", "Cascadia Code", Consolas, "DejaVu Sans Mono", monospace';
