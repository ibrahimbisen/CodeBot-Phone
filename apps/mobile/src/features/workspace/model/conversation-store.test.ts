import type { ConversationMessage, ConversationPage } from "@codebot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { MobileConversationStore } from "./conversation-store";

const message = (id: number): ConversationMessage => ({
  id: `m${id}`,
  author: "user",
  source: "user",
  text: `${id}`,
  createdAt: new Date(id).toISOString(),
  status: "completed",
});

const page = (from: number, to: number, revision: number, hasOlder = false): ConversationPage => ({
  agentId: "agent",
  threadId: "thread",
  activeTurnId: null,
  revision,
  messages: Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => message(from + index)),
  references: {},
  pageInfo: { hasOlder, olderCursor: hasOlder ? `before-${from}` : null },
});

function open(first: ConversationPage) {
  const store = new MobileConversationStore(() => () => undefined);
  store.subscribe("agent", () => undefined);
  store.applyPage(first);
  return { store, ids: () => store.get("agent")?.messages.map((entry) => entry.id) };
}

describe("a chat that the computer took back to an earlier message", () => {
  it("drops the removed messages", () => {
    const { store, ids } = open(page(1, 6, 1));
    store.applyPage(page(1, 3, 2));
    expect(ids()).toEqual(["m1", "m2", "m3"]);
  });

  it("drops them when the new page starts before the shown one", () => {
    const { store, ids } = open(page(5, 8, 1, true));
    store.applyPage(page(3, 6, 2, true));
    expect(ids()).toEqual(["m3", "m4", "m5", "m6"]);
    expect(store.get("agent")?.pageInfo.olderCursor).toBe("before-3");
  });

  it("shows an empty chat after the first message was taken back", () => {
    const { store, ids } = open(page(1, 4, 1));
    store.applyPage(page(1, 0, 2));
    expect(ids()).toEqual([]);
  });
});
