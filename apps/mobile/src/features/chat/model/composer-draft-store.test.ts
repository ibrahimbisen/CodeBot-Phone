import { describe, expect, it, vi } from "vitest";
import type { ChatAttachment } from "../components/use-chat-attachments";
import type { DraftChat, DraftStorage } from "./composer-draft-store";

vi.mock("@codebot/contracts/input-limits", () => ({ INPUT_LIMITS: { attachments: 10 } }));

const { ComposerDraftStore } = await import("./composer-draft-store");

const WRITER: DraftChat = { kind: "agent", serverId: "a", id: "writer" };
const THREAD: DraftChat = { kind: "task", serverId: "a", id: "writer/one" };

function phone() {
  let list: string | null = null;
  let locked = false;
  const files = new Map<string, string>();
  let names = 0;
  const storage: DraftStorage = {
    load: async () => {
      if (locked) throw new Error("The phone is locked.");
      return list ? JSON.parse(list) : null;
    },
    save: async (value) => {
      list = JSON.stringify(value);
    },
    writeFile: async (file) => {
      const name = `file-${++names}.jpg`;
      files.set(name, file.base64);
      return name;
    },
    readFile: async ({ fileName, ...file }) => {
      const base64 = files.get(fileName);
      if (base64 === undefined) throw new Error("No file.");
      return { ...file, base64 };
    },
    dropCopy: () => {},
    removeFile: async (name) => void files.delete(name),
    removeOtherFiles: async (used) => {
      for (const name of files.keys()) if (!used.has(name)) files.delete(name);
    },
    erase: async () => {
      list = null;
      files.clear();
    },
  };
  let ids = 0;
  return {
    files,
    saved: () => list,
    lock: (value: boolean) => {
      locked = value;
    },
    async start() {
      const store = new ComposerDraftStore(storage, () => `send-${++ids}`);
      await store.load();
      return store;
    },
  };
}

function photo(name: string): ChatAttachment {
  return { id: `mobile-draft-attachment-${name}`, name, mimeType: "image/jpeg", base64: `${name}+content`, size: 3 };
}

async function settle(store: InstanceType<typeof ComposerDraftStore>, ...chats: DraftChat[]) {
  for (const chat of chats) {
    for (let turn = 0; turn < 3; turn += 1) await store.attachments(chat).settled();
  }
  await store.flush();
}

describe("the draft of a chat", () => {
  it("is there after the app started again, apart for each server and chat", async () => {
    const device = phone();
    const first = await device.start();
    first.setText(WRITER, "Hello");
    first.setText({ ...WRITER, serverId: "b" }, "Other server");
    first.setText({ ...WRITER, id: "editor" }, "Other agent");
    first.setText({ ...WRITER, kind: "channel" }, "Group");
    await first.flush();
    const second = await device.start();
    expect(second.text(WRITER)).toBe("Hello");
    expect(second.text({ ...WRITER, serverId: "b" })).toBe("Other server");
    expect(second.text({ ...WRITER, id: "editor" })).toBe("Other agent");
    expect(second.text({ ...WRITER, kind: "channel" })).toBe("Group");
  });

  it("leaves the phone after the send, but not before the outbox has the message", async () => {
    const device = phone();
    const store = await device.start();
    const list = store.attachments(WRITER);
    list.open();
    store.setText(WRITER, "Hello");
    list.set([photo("one")]);
    await settle(store, WRITER);
    let saved = () => {};
    store.setText(WRITER, "");
    list.set([]);
    store.holdSavesUntil(new Promise<void>((resolve) => (saved = resolve)));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(device.saved()).toContain("Hello");
    expect(device.files.size).toBe(1);
    saved();
    await settle(store, WRITER);
    expect(device.saved()).not.toContain("Hello");
    expect(device.files.size).toBe(0);
    const next = await device.start();
    expect(next.text(WRITER)).toBe("");
    expect(next.files(WRITER)).toEqual([]);
  });

  it("does not replace saved drafts that could not be read", async () => {
    const device = phone();
    const first = await device.start();
    first.setText(WRITER, "Hello");
    await first.flush();
    device.lock(true);
    const second = await device.start();
    second.setText(WRITER, "More");
    await second.flush();
    expect(device.saved()).toContain("Hello");
    device.lock(false);
    await second.load();
    expect(second.text(WRITER)).toBe("Hello\nMore");
  });

  it("goes away with its server and at the sign-out", async () => {
    const device = phone();
    const store = await device.start();
    store.setText(WRITER, "Hello");
    store.setText({ ...WRITER, serverId: "b" }, "Stays");
    store.attachments(WRITER).set([photo("one")]);
    await settle(store, WRITER);
    store.deleteServers(new Set(["a"]));
    await settle(store, WRITER);
    expect(device.files.size).toBe(0);
    expect(device.saved()).not.toContain("Hello");
    expect(device.saved()).toContain("Stays");
    await store.erase();
    expect(device.saved()).toBeNull();
    store.setText(WRITER, "Late");
    await store.flush();
    expect(device.saved()).toBeNull();
  });
});

describe("the files of a draft", () => {
  it("are there when the chat opens again, and after a restart", async () => {
    const device = phone();
    const store = await device.start();
    const list = store.attachments(WRITER);
    const close = list.open();
    list.set([photo("one"), photo("two")]);
    await settle(store, WRITER);
    close();
    await settle(store, WRITER);
    expect(list.get()).toEqual([]);
    list.open();
    expect(list.isLoading()).toBe(true);
    await settle(store, WRITER);
    expect(list.isLoading()).toBe(false);
    expect(list.get()).toEqual([photo("one"), photo("two")]);

    const next = (await device.start()).attachments(WRITER);
    next.open();
    await next.settled();
    expect(next.get()).toEqual([photo("one"), photo("two")]);
  });

  it("are the same in two screens of one chat", async () => {
    const store = await phone().start();
    const below = store.attachments(WRITER);
    const above = store.attachments({ ...WRITER });
    below.open();
    const close = above.open();
    below.set([photo("one")]);
    expect(above.get()).toEqual([photo("one")]);
    above.set([]);
    close();
    await settle(store, WRITER);
    expect(below.get()).toEqual([]);
  });
});

describe("a send from a thread", () => {
  it("puts the failed text before the new text, and only takes the files that went out", async () => {
    const device = phone();
    const store = await device.start();
    const list = store.attachments(THREAD);
    list.open();
    list.set([photo("one")]);
    store.setText(THREAD, "First");
    const failing = store.send(THREAD, "First", []);
    expect(store.text(THREAD)).toBe("");
    store.setText(THREAD, "Second");
    failing.failed();
    expect(store.text(THREAD)).toBe("First\nSecond");

    const ids = [photo("one").id];
    const send = store.send(THREAD, "First\nSecond", ids);
    expect(store.sendsFiles(THREAD)).toBe(true);
    list.set([...list.get(), photo("late")]);
    list.remove(new Set(ids));
    send.sent();
    expect(store.sendsFiles(THREAD)).toBe(false);
    expect(list.get()).toEqual([photo("late")]);
    expect(store.text(THREAD)).toBe("");
  });

  it("takes the files that went out also when the thread is closed", async () => {
    const device = phone();
    const store = await device.start();
    const list = store.attachments(THREAD);
    const close = list.open();
    list.set([photo("one"), photo("two")]);
    await settle(store, THREAD);
    close();
    await settle(store, THREAD);
    list.remove(new Set([photo("one").id]));
    await settle(store, THREAD);
    expect(device.files.size).toBe(1);
    list.open();
    await settle(store, THREAD);
    expect(list.get()).toEqual([photo("two")]);
  });

  it("gives each failed text its first ID again, so that the host keeps one copy", async () => {
    const store = await phone().start();
    const a = store.send(THREAD, "A", []);
    a.failed();
    store.setText(THREAD, "");
    const b = store.send(THREAD, "B", []);
    b.failed();
    store.setText(THREAD, "");
    expect(store.send(THREAD, "A", []).id).toBe(a.id);
    expect(store.send(THREAD, "B", []).id).toBe(b.id);
    expect(store.send(THREAD, "A", [photo("one").id]).id).not.toBe(a.id);
    expect(store.send({ ...THREAD, id: "writer/two" }, "A", []).id).not.toBe(a.id);
  });

  it("comes back with the same ID when the system closed the app during the send", async () => {
    const device = phone();
    const first = await device.start();
    const { id } = first.send(THREAD, "Long text", []);
    await first.flush();
    const second = await device.start();
    expect(second.text(THREAD)).toBe("Long text");
    const repeated = second.send(THREAD, "Long text", []);
    expect(repeated.id).toBe(id);
    repeated.sent();
    await second.flush();
    expect((await device.start()).text(THREAD)).toBe("");
  });

  it("gives what the user wrote during the start of a thread to that thread", async () => {
    const device = phone();
    const store = await device.start();
    const draft: DraftChat = { ...THREAD, id: "writer/new" };
    store.attachments(draft).set([photo("one")]);
    store.setText(draft, "Next");
    store.move(draft, THREAD);
    await settle(store, draft, THREAD, draft);
    const next = await device.start();
    expect(next.text(THREAD)).toBe("Next");
    expect(next.files(THREAD)).toHaveLength(1);
    expect(next.text(draft)).toBe("");
    expect(next.files(draft)).toEqual([]);
    expect(device.files.size).toBe(1);
  });
});
