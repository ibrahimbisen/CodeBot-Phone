import { sourceText } from "@codebot/i18n/source";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decodePersistedOutbox, type OutboxTarget } from "./outbox";
import type { OutboxDelivery, OutboxDeliveryResult, OutboxStorage } from "./outbox-store";

vi.mock("@/features/workspace/model/connection-waits", () => import("../../workspace/model/connection-waits"));

const { OutboxStore } = await import("./outbox-store");
const { uploadChatAttachments } = await import("./upload-chat-attachments");
const { conversationMessageId } = await import("../../workspace/model/conversation");

const CHANNEL: OutboxTarget = { kind: "channel", serverId: "a", channelId: "notes", recipientAgentId: null };
const AGENT: OutboxTarget = { kind: "agent", serverId: "a", agentId: "writer" };
const HELLO = { text: "Hello", replyToMessageId: null, files: [] };
const PHOTO = {
  text: "Look",
  replyToMessageId: null,
  files: [{ id: "photo", name: "photo.jpg", mimeType: "image/jpeg", base64: "AAAA", size: 3 }],
};
const ONLINE = new Set(["a"]);
const REFUSED = Object.assign(new Error("Wait until the agent is ready."), { reference: "http/409" });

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

/** The files of one account. They stay when the app stops. */
function savedOnPhone(): OutboxStorage {
  let list: string | null = null;
  const contents = new Map<string, string>();
  return {
    load: async () => (list ? decodePersistedOutbox(JSON.parse(list)) : null),
    save: async (outbox) => {
      list = JSON.stringify(outbox);
    },
    keepUnreadable: async () => {},
    writeFiles: async (id, files) =>
      files.map(({ base64, ...file }, index) => {
        contents.set(`${id}/${index}`, base64);
        return { ...file, fileName: String(index) };
      }),
    readFile: async (id, file) => contents.get(`${id}/${file.fileName}`) ?? "",
    fileUri: (id, file) => `file:///${id}/${file.fileName}`,
    removeFiles: async () => {},
  };
}

function openApp(
  storage: OutboxStorage | null,
  deliver: (text: string, delivery: OutboxDelivery) => Promise<OutboxDeliveryResult>,
) {
  let ids = 0;
  const run = Math.random().toString(36).slice(2);
  return new OutboxStore({
    storage,
    randomId: () => `${run}-${++ids}`,
    describeError: String,
    deliver: (message, delivery) => deliver(message.text, delivery),
  });
}

async function reconnect(outbox: InstanceType<typeof OutboxStore>, times: number) {
  for (let time = 0; time < times; time += 1) {
    outbox.setOnline(new Set());
    outbox.setOnline(ONLINE);
    await vi.advanceTimersByTimeAsync(60_000);
  }
}

describe("a command of the host", () => {
  it("leaves the outbox when the host did it, and lets the next message go", async () => {
    const received: string[] = [];
    const outbox = openApp(null, async (text, delivery) => {
      await delivery.beforeStore(true);
      received.push(text);
      const deliveries =
        text === "/clear" ? [] : [{ id: "m", recipientAgentId: "writer", status: "queued" as const, position: 1 }];
      return { messageId: conversationMessageId({ messageId: "m", deliveries }, "writer") };
    });
    await outbox.load();
    outbox.setOnline(ONLINE);
    outbox.add(AGENT, { ...HELLO, text: "/clear" });
    outbox.add(AGENT, HELLO);
    await vi.advanceTimersByTimeAsync(1_000);
    await reconnect(outbox, 2);
    expect(received).toEqual(["/clear", "Hello"]);
    expect(outbox.snapshot().messages).toMatchObject([{ text: "Hello", state: "sent" }]);
  });

  it.each([
    ["the host refuses it", REFUSED, "failed"],
    ["the connection breaks before the answer", new Error(sourceText("error.remote.connectionDropped")), "failed"],
  ])("does not run again by itself when %s", async (_case, error, state) => {
    const storage = savedOnPhone();
    const received: string[] = [];
    const deliver = async (text: string, delivery: OutboxDelivery) => {
      await delivery.beforeStore(true);
      received.push(text);
      throw error;
    };
    const outbox = openApp(storage, deliver);
    await outbox.load();
    outbox.setOnline(ONLINE);
    outbox.add(AGENT, { ...HELLO, text: " /Clear " });
    await vi.advanceTimersByTimeAsync(1_000);
    await reconnect(outbox, 2);
    outbox.setOnline(new Set());
    const restarted = openApp(storage, deliver);
    await restarted.load();
    await reconnect(restarted, 2);
    expect(received).toHaveLength(1);
    expect(restarted.snapshot().messages).toMatchObject([{ state }]);
  });

  it("goes again when the user asks for it after the host refused it", async () => {
    let refuse = true;
    const received: string[] = [];
    const outbox = openApp(null, async (text, delivery) => {
      await delivery.beforeStore(true);
      received.push(text);
      if (refuse) throw REFUSED;
      return { messageId: null };
    });
    await outbox.load();
    outbox.setOnline(ONLINE);
    const { clientMessageId } = outbox.add(AGENT, { ...HELLO, text: "/compact" });
    await vi.advanceTimersByTimeAsync(1_000);
    refuse = false;
    outbox.retry(clientMessageId);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(received).toEqual(["/compact", "/compact"]);
    expect(outbox.snapshot().messages).toEqual([]);
  });
});

describe("a send that the user cancelled", () => {
  async function cancelDuring(step: "upload" | "send", failure?: Error) {
    const storage = savedOnPhone();
    let release = () => {};
    const received: string[] = [];
    const outbox = openApp(storage, async (text, delivery) => {
      const held = () => new Promise<void>((resolve) => (release = resolve));
      const messageId = await uploadChatAttachments(delivery.files, {
        cancelled: delivery.cancelled,
        upload: async () => {
          if (step === "upload") await held();
          return { id: "draft" };
        },
        discard: async () => {},
        send: async () => {
          await delivery.beforeStore(true);
          if (step === "send") await held();
          if (failure) throw failure;
          received.push(text);
          return "m";
        },
      });
      return { messageId };
    });
    await outbox.load();
    outbox.setOnline(ONLINE);
    const { clientMessageId } = outbox.add(AGENT, PHOTO);
    await vi.advanceTimersByTimeAsync(1_000);
    outbox.cancelUpload(clientMessageId);
    await vi.advanceTimersByTimeAsync(1_000);
    return { storage, received, outbox, finish: () => release() };
  }

  async function restart(storage: OutboxStorage) {
    const received: string[] = [];
    const outbox = openApp(storage, async (text) => {
      received.push(text);
      return { messageId: "m" };
    });
    await outbox.load();
    await reconnect(outbox, 2);
    return { received, outbox };
  }

  it("goes back to the composer after a restart, and not to the agent", async () => {
    const first = await cancelDuring("upload");
    first.finish();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(first.outbox.snapshot().messages).toMatchObject([{ state: "failed", returned: true }]);
    const { received, outbox } = await restart(first.storage);
    expect(received).toEqual([]);
    const [message] = outbox.snapshot().messages;
    expect(message).toMatchObject({ text: "Look", state: "failed", returned: true });
    const draft = await outbox.edit(message?.clientMessageId ?? "");
    expect(draft).toMatchObject({ text: "Look", files: [{ name: "photo.jpg", base64: "AAAA" }] });
  });

  it("does not go out when the system closed the app before the cancel was complete", async () => {
    const { received, outbox } = await restart((await cancelDuring("upload")).storage);
    expect(received).toEqual([]);
    expect(outbox.snapshot().messages).toMatchObject([{ state: "failed", returned: true }]);
  });

  it.each([
    ["the connection breaks", new Error(sourceText("error.remote.connectionDropped"))],
    ["the server gives no clear answer", Object.assign(new Error("Bad gateway"), { reference: "http/502" })],
  ])("stays marked as not confirmed when %s", async (_case, failure) => {
    const first = await cancelDuring("send", failure);
    first.finish();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(first.outbox.snapshot().messages).toMatchObject([{ returned: false, repeatSafe: false }]);
    expect((await restart(first.storage)).received).toEqual([]);
  });

  it("goes back to the composer when the host refused it", async () => {
    const first = await cancelDuring("send", REFUSED);
    first.finish();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(first.outbox.snapshot().messages).toMatchObject([{ state: "failed", returned: true }]);
  });
});

it("keeps a changed message that waits for the user, in place of the first one", async () => {
  const received: string[] = [];
  const outbox = openApp(savedOnPhone(), async (text) => {
    received.push(text);
    return { messageId: null };
  });
  await outbox.load();
  const { clientMessageId } = outbox.add(AGENT, HELLO);
  await outbox.edit(clientMessageId);
  const changed = outbox.add(AGENT, { ...HELLO, text: "Hello again" }, [clientMessageId], true);
  await outbox.whenSaved(changed.clientMessageId);
  await vi.advanceTimersByTimeAsync(1_000);
  await reconnect(outbox, 2);
  expect(received).toEqual([]);
  expect(outbox.snapshot().messages).toMatchObject([{ text: "Hello again", state: "failed", stopped: true }]);
  outbox.retry(changed.clientMessageId);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(received).toEqual(["Hello again"]);
});
