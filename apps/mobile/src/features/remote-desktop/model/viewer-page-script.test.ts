import { describe, expect, it } from "vitest";
import { viewerCall, viewerPageScript } from "./viewer-page-script";

/** Runs the page script against a small fake page and gives the text and keys that it sends. */
function typed(text: string): string {
  const sent: string[] = [];
  const page: Record<string, unknown> = {
    app: { stream: { getInput: () => ({ sendText: (value: string) => sent.push(value) }) } },
  };
  const document = {
    head: { appendChild: () => undefined },
    createElement: () => ({}),
    querySelectorAll: () => [],
    dispatchEvent: (event: { type: string; key: string }) => {
      if (event.type === "keydown" && event.key !== "Shift") sent.push(event.key);
    },
  };
  class KeyboardEvent {
    readonly key: string;
    constructor(
      readonly type: string,
      init: { key: string },
    ) {
      this.key = init.key;
    }
  }
  const run = new Function(
    ...["window", "document", "localStorage", "KeyboardEvent", "addEventListener", "requestAnimationFrame", "script"],
    "eval(script)",
  );
  const storage = { getItem: () => null, setItem: () => undefined };
  const script = viewerPageScript("smooth", "trackpad", undefined, "black", { top: 0, bottom: 0 });
  const nothing = () => undefined;
  run(page, document, storage, KeyboardEvent, nothing, nothing, `${script}\n${viewerCall("type", text)}`);
  return sent.join("");
}

describe("the typed text of the remote desktop", () => {
  it("keeps emoji and other characters that no key has", () => {
    expect(typed("a😀b é 漢")).toBe("a😀b é 漢");
  });

  it("keeps a long text of emoji whole", () => {
    expect(typed("😀".repeat(100))).toBe("😀".repeat(100));
  });
});
