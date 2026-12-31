import { expect, test } from "vitest";
import { TerminalTranscript } from "./terminal-transcript";

test("keeps the last output from the start of a line, with the modes of the removed part", () => {
  const transcript = new TerminalTranscript(20, 40);
  transcript.add("\u001b[?1049h\u001b[?2004h\u001b[?25l\u001b[?2004l");
  transcript.add(`${"a".repeat(20)}\nlast line of text`);
  expect(transcript.text()).toBe("\u001b[?1049h\u001b[?25l\u001b[?2004llast line of text");
});
