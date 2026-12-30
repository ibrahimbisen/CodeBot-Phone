import { expect, test } from "vitest";
import { TerminalKeyboard } from "./terminal-keyboard";
import { pasteSequence, typedSequence } from "./terminal-keys";

function keyboard(accepts = true) {
  const sent: string[] = [];
  const keys = new TerminalKeyboard((data) => {
    if (accepts) sent.push(data);
    return accepts;
  });
  return { keys, sent };
}

test("Ctrl changes one key and then releases", () => {
  const { keys, sent } = keyboard();
  keys.toggle("ctrl");
  keys.text("c");
  keys.text("c");
  expect(sent).toEqual(["\u0003", "c"]);
  expect(keys.modifiers()).toEqual({ ctrl: false, alt: false });
});

test("Ctrl releases when the bar closes, on paste, on ^C and when the terminal takes no input", () => {
  const { keys, sent } = keyboard();
  keys.toggle("ctrl");
  keys.release();
  keys.text("a");
  keys.toggle("ctrl");
  keys.paste("x");
  keys.toggle("ctrl");
  keys.interrupt();
  keys.text("b");
  expect(sent).toEqual(["a", "x", "\u0003", "b"]);

  const refused = keyboard(false);
  refused.keys.toggle("ctrl");
  expect(refused.keys.text("c")).toBe(false);
  expect(refused.keys.modifiers().ctrl).toBe(false);
});

test("arrows follow the mode of the program", () => {
  const { keys, sent } = keyboard();
  keys.key("up");
  keys.modes = { cursorKeys: true, bracketedPaste: false };
  keys.key("up");
  keys.toggle("ctrl");
  keys.key("left");
  keys.key("escape");
  keys.key("tab");
  expect(sent).toEqual(["\u001b[A", "\u001bOA", "\u001b[1;5D", "\u001b", "\t"]);
});

test("a correction of the phone keyboard removes the old letters", () => {
  const { keys, sent } = keyboard();
  keys.change("", "gti");
  keys.change("gti", "git");
  keys.change("git", "git\n");
  expect(sent).toEqual(["gti", "\u007f\u007fit", "\r"]);
});

test("signs of the phone keyboard become the signs of a command", () => {
  const none = { ctrl: false, alt: false };
  expect(typedSequence("echo \u201ca\u201d \u2014all", none)).toBe('echo "a" --all');
});

test("pasted text cannot end the paste and run", () => {
  expect(pasteSequence("a\u001b[201~\nrm", true)).toBe("\u001b[200~a[201~\rrm\u001b[201~");
  expect(pasteSequence("a\r\nb", false)).toBe("a\rb");
});
