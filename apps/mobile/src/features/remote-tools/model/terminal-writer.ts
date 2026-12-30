import type { Terminal } from "@xterm/xterm";

const RESET = "\u001bc";

interface TerminalWriterEvents {
  onReply: (data: string) => void;
  onShown: (length: number) => void;
  onParsed: () => void;
}

/**
 * Writes the output of the host to the terminal. A program can ask the terminal a question in its output. For output
 * that is kept from before, the answer would arrive as typed text in the shell, so the terminal gives none.
 */
export function createTerminalWriter(terminal: Pick<Terminal, "write" | "onData">, events: TerminalWriterEvents) {
  let quiet = 0;
  terminal.onData((data) => {
    if (quiet === 0) events.onReply(data);
  });
  const writeKept = (data: string, done: () => void) => {
    terminal.write("", () => {
      quiet += 1;
    });
    terminal.write(data, () => {
      quiet -= 1;
      done();
      events.onParsed();
    });
  };
  return {
    replay(text: string) {
      // The reset goes in the same queue as the output: old output that still waits must not come after it.
      writeKept(RESET + text, () => undefined);
    },
    write(data: string, kept: boolean) {
      const shown = () => events.onShown(data.length);
      if (kept) return writeKept(data, shown);
      terminal.write(data, () => {
        shown();
        events.onParsed();
      });
    },
  };
}
