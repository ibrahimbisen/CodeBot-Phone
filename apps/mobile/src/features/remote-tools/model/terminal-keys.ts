export type TerminalKey =
  | "enter"
  | "backspace"
  | "escape"
  | "tab"
  | "up"
  | "down"
  | "right"
  | "left"
  | "home"
  | "end"
  | "pageUp"
  | "pageDown";

export interface KeyModifiers {
  ctrl: boolean;
  alt: boolean;
}

/** What the program in the terminal asked for. The terminal view reports it. */
export interface TerminalModes {
  cursorKeys: boolean;
  bracketedPaste: boolean;
}

const ESC = "\u001b";
const LETTER_KEYS = { up: "A", down: "B", right: "C", left: "D", home: "H", end: "F" } as const;
const PLAIN_KEYS = { enter: "\r", backspace: "\u007f", escape: ESC, tab: "\t" } as const;
const PAGE_KEYS = { pageUp: "5", pageDown: "6" } as const;

export function keySequence(key: TerminalKey, { ctrl, alt }: KeyModifiers, cursorKeys: boolean): string {
  const modifier = 1 + (alt ? 2 : 0) + (ctrl ? 4 : 0);
  switch (key) {
    case "enter":
    case "backspace":
    case "escape":
    case "tab": {
      const plain = key === "backspace" && ctrl ? "\b" : PLAIN_KEYS[key];
      return alt ? ESC + plain : plain;
    }
    case "pageUp":
    case "pageDown":
      return `${ESC}[${PAGE_KEYS[key]}${modifier > 1 ? `;${modifier}` : ""}~`;
    default:
      if (modifier > 1) return `${ESC}[1;${modifier}${LETTER_KEYS[key]}`;
      return `${ESC}${cursorKeys ? "O" : "["}${LETTER_KEYS[key]}`;
  }
}

function controlCharacter(character: string): string {
  if (character === " " || character === "@") return "\u0000";
  if (character === "?") return "\u007f";
  if (character === "/") return "\u001f";
  const code = character.toUpperCase().charCodeAt(0);
  return character.length === 1 && code >= 0x41 && code <= 0x5f ? String.fromCharCode(code & 0x1f) : character;
}

const SMART_SIGNS: Readonly<Record<string, string>> = {
  "\u201c": '"',
  "\u201d": '"',
  "\u201e": '"',
  "\u2018": "'",
  "\u2019": "'",
  "\u201a": "'",
  "\u2013": "--",
  "\u2014": "--",
  "\u2026": "...",
};

/** Typed text for the terminal. The phone keyboard changes " and -- to print signs, which a command does not take. */
export function typedSequence(text: string, { ctrl, alt }: KeyModifiers): string {
  const plain = text.replace(/[\u201c-\u201e\u2018-\u201a\u2013\u2014\u2026]/gu, (sign) => SMART_SIGNS[sign] ?? sign);
  const [first = "", ...rest] = Array.from(plain.replace(/\r?\n/gu, "\r"));
  if (first === "") return "";
  return (alt ? ESC : "") + (ctrl ? controlCharacter(first) : first) + rest.join("");
}

/** Pasted text without Escape characters, so that the text cannot end the paste and run as typed keys. */
export function pasteSequence(text: string, bracketedPaste: boolean): string {
  const lines = text.replaceAll(ESC, "").replace(/\r?\n/gu, "\r");
  return bracketedPaste ? `${ESC}[200~${lines}${ESC}[201~` : lines;
}
