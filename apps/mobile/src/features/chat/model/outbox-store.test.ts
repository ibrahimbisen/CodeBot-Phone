import { sourceText } from "@codebot/i18n/source";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OutboxTarget } from "./outbox";

vi.mock("@/features/workspace/model/connection-waits", () => import("../../workspace/model/connection-waits"));
vi.mock("./upload-chat-attachments", () => ({ ChatUploadCancelledError: class extends Error {} }));

const { OutboxStore } = await import("./outbox-store");

const CHANNEL: OutboxTarget = { kind: "channel", serverId: "a", channelId: "notes", recipientAgentId: null };
const AGENT: OutboxTarget = { kind: "agent", serverId: "a", agentId: "writer" };
const HELLO = { text: "Hello", replyToMessageId: null, files: [] };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function breakAfterTheHostStored(target: OutboxTarget, repeatSafe: boolean) {
  const stored = new Set<string>();
  const received: string[] = [];
  let ids = 0;
  const outbox = new OutboxStore({
    storage: null,
    randomId: () => `message-${++ids}`,
    describeError: String,
    deliver: async (message, delivery) => {
      await delivery.beforeStore(repeatSafe);
      received.push(message.clientMessageId);
      stored.add(message.clientMessageId);
      if (received.length === 1) {
        outbox.setOnline(new Set());
        throw new Error(sourceText("error.remote.connectionDropped"));
      }
      return { messageId: null };
    },
  });
  await outbox.load();
  outbox.setOnline(new Set(["a"]));
  outbox.add(target, HELLO);
  await vi.advanceTimersByTimeAsync(1_000);
  outbox.setOnline(new Set(["a"]));
  await vi.advanceTimersByTimeAsync(60_000);
  return { outbox, stored, received };
}

describe("a message when the connection breaks before the answer", () => {
  it("goes out again with the same ID, so that the host keeps one copy", async () => {
    const { outbox, stored, received } = await breakAfterTheHostStored(CHANNEL, true);
    expect(received).toEqual(["message-1", "message-1"]);
    expect(stored.size).toBe(1);
    expect(outbox.snapshot().messages).toEqual([]);
  });

  it("does not go out again to a host that cannot find copies", async () => {
    const { outbox, received } = await breakAfterTheHostStored(AGENT, false);
    expect(received).toEqual(["message-1"]);
    expect(outbox.snapshot().messages).toMatchObject([{ state: "failed", repeatSafe: false }]);
  });
});
