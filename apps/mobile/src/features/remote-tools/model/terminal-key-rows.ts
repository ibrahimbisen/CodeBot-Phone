import type { MobileTextKey } from "@codebot/i18n/mobile";

/** The signs that a phone keyboard hides, the most used ones first. The screen reader says the name. */
export const TERMINAL_SIGNS = [
  ["|", "pipe"],
  ["/", "slash"],
  ["-", "minus"],
  ["_", "underscore"],
  ["~", "tilde"],
  ["*", "star"],
  ["$", "dollar"],
  ["&", "ampersand"],
  [";", "semicolon"],
  [":", "colon"],
  ['"', "quote"],
  ["'", "apostrophe"],
  ["`", "backtick"],
  ["\\", "backslash"],
  ["<", "less"],
  [">", "greater"],
  ["=", "equals"],
  ["#", "hash"],
  ["!", "exclamation"],
  ["(", "parenOpen"],
  [")", "parenClose"],
  ["[", "bracketOpen"],
  ["]", "bracketClose"],
  ["{", "braceOpen"],
  ["}", "braceClose"],
] as const;

type SignName = (typeof TERMINAL_SIGNS)[number][1];

export function terminalSignKey(name: SignName): MobileTextKey {
  return `mobile.remoteTools.terminal.sign.${name}`;
}
