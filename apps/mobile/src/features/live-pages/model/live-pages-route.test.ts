import { describe, expect, it } from "vitest";
import { livePagesRoute } from "./live-pages-wire";

// A stack of screens like the router keeps it: push adds a screen, back (button or edge swipe) removes the top one.
function stackAfter(steps: ("agents" | "list" | `folder:${string}` | "page" | "back")[]): string[] {
  const stack: string[] = [];
  for (const step of steps) {
    if (step === "back") stack.pop();
    else if (step === "agents") stack.push("agents");
    else if (step === "list") stack.push(JSON.stringify(livePagesRoute("s1", null)));
    else if (step === "page") stack.push("page");
    else stack.push(JSON.stringify(livePagesRoute("s1", step.slice(7))));
  }
  return stack;
}

describe("livePagesRoute", () => {
  it("has no folder for the top list, and the folder id for a folder", () => {
    expect(livePagesRoute("s1", null).params).toEqual({ serverId: "s1" });
    expect(livePagesRoute("s1", "f1").params).toEqual({ serverId: "s1", folderId: "f1" });
  });

  it("goes back one step at a time: page, folder, folder above, list, agents", () => {
    const steps = ["agents", "list", "folder:a", "folder:b", "page"] as const;
    const top = (extra: number) => stackAfter([...steps, ...Array<"back">(extra).fill("back")]).at(-1);
    expect(top(0)).toBe("page");
    expect(top(1)).toBe(JSON.stringify(livePagesRoute("s1", "b")));
    expect(top(2)).toBe(JSON.stringify(livePagesRoute("s1", "a")));
    expect(top(3)).toBe(JSON.stringify(livePagesRoute("s1", null)));
    expect(top(4)).toBe("agents");
  });

  it("goes back from a page opened in the search to the same list screen (it keeps its search text)", () => {
    expect(stackAfter(["agents", "list", "page", "back"])).toEqual(stackAfter(["agents", "list"]));
  });

  it("goes back from a page opened from a chat to the chat", () => {
    expect(stackAfter(["agents", "page", "back"])).toEqual(["agents"]);
  });
});
