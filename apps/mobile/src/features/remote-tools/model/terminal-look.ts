import type { ITheme } from "@xterm/xterm";

export type TerminalAppearance = "light" | "dark";

export const TERMINAL_FONT = 'ui-monospace, Menlo, "Roboto Mono", "Droid Sans Mono", monospace';

/** The same 16 colors as the terminal of the desktop app. */
const DARK_ANSI = {
  black: "#45454a",
  red: "#f2646c",
  green: "#4fd08a",
  yellow: "#f0c45c",
  blue: "#5aa8ff",
  magenta: "#d58cf5",
  cyan: "#4ccfd6",
  white: "#d4d4d8",
  brightBlack: "#6c6c72",
  brightRed: "#ff8b91",
  brightGreen: "#7fe2a9",
  brightYellow: "#ffd97e",
  brightBlue: "#88c0ff",
  brightMagenta: "#e5aaff",
  brightCyan: "#80e3e9",
  brightWhite: "#ffffff",
} as const satisfies ITheme;

const LIGHT_ANSI = {
  black: "#1f2328",
  red: "#cf222e",
  green: "#116329",
  yellow: "#7d4e00",
  blue: "#0969da",
  magenta: "#8250df",
  cyan: "#1b7c83",
  white: "#6e7781",
  brightBlack: "#57606a",
  brightRed: "#a40e26",
  brightGreen: "#1a7f37",
  brightYellow: "#633c01",
  brightBlue: "#218bff",
  brightMagenta: "#a475f9",
  brightCyan: "#3192aa",
  brightWhite: "#8c959f",
} as const satisfies ITheme;

/** Colors for a terminal on the page color of the app. */
export function terminalTheme(appearance: TerminalAppearance, background: string, foreground: string): ITheme {
  const dark = appearance === "dark";
  return {
    ...(dark ? DARK_ANSI : LIGHT_ANSI),
    background,
    foreground,
    cursor: foreground,
    cursorAccent: background,
    selectionBackground: dark ? "#4d6fa8a6" : "#9cc3ffa6",
  };
}
