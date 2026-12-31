// @vitest-environment jsdom
// @ts-expect-error The phone app has no Node types, but the tests run on Node.
import { readFileSync } from "node:fs";
// @ts-expect-error The same.
import { createRequire } from "node:module";
import { Terminal } from "@xterm/xterm";
import { expect, test } from "vitest";
import { createTerminalWriter } from "./terminal-writer";
import { XTERM_STYLE } from "./xterm-style";

const QUESTION = "\u001b[c";

function open() {
  const terminal = new Terminal({ allowProposedApi: true, cols: 40, rows: 5 });
  const replies: string[] = [];
  let shown = 0;
  const writer = createTerminalWriter(terminal, {
    onReply: (data) => replies.push(data),
    onShown: (length) => {
      shown += length;
    },
    onParsed: () => undefined,
  });
  const parsed = () => new Promise<void>((resolve) => terminal.write("", resolve));
  return { terminal, writer, replies, parsed, shown: () => shown };
}

test("answers a program, but not a question in kept output", async () => {
  const { writer, replies, parsed, shown } = open();
  writer.replay(`old${QUESTION}`);
  writer.write(QUESTION, true);
  await parsed();
  expect(replies).toEqual([]);
  writer.write(QUESTION, false);
  await parsed();
  expect(replies).toHaveLength(1);
  expect(shown()).toBe(QUESTION.length * 2);
});

test("a replay replaces the text", async () => {
  const { terminal, writer, parsed } = open();
  writer.write("one", false);
  writer.replay("two");
  await parsed();
  expect(terminal.buffer.active.getLine(0)?.translateToString(true)).toBe("two");
});

test("the copied style is the style of the package", () => {
  const file = createRequire(import.meta.url).resolve("@xterm/xterm/css/xterm.css");
  expect(XTERM_STYLE).toBe(readFileSync(file, "utf8"));
});
