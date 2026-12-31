import { isBoolean, isDynamicRecord, isString } from "@codebot/contracts/runtime-values";
import type { ChatAttachment } from "../components/use-chat-attachments";
import { AttachmentList } from "./attachment-list";
import { decodeFile, type OutboxFile } from "./outbox";

export interface DraftChat {
  kind: "agent" | "channel" | "task";
  serverId: string;
  id: string;
}

/** A text on its way to the host without the outbox. A repeat of the same text and files uses the same ID. */
interface DraftSend {
  id: string;
  text: string;
  fileIds: readonly string[];
  failed: boolean;
  at: number;
}

interface Draft {
  serverId: string;
  text: string;
  files: readonly OutboxFile[];
  sends: readonly DraftSend[];
}

type Drafts = Readonly<Record<string, Draft>>;

export interface DraftStorage {
  /** Null when nothing is saved. An error means that the file is there and could not be read. */
  load: () => Promise<unknown>;
  save: (value: { version: 1; drafts: Drafts }) => Promise<void>;
  writeFile: (file: ChatAttachment) => Promise<string>;
  readFile: (file: OutboxFile) => Promise<ChatAttachment>;
  /** Deletes the copy that `readFile` made for the composer. */
  dropCopy: (file: ChatAttachment) => void;
  removeFile: (fileName: string) => Promise<void>;
  removeOtherFiles: (fileNames: ReadonlySet<string>) => Promise<void>;
  erase: () => Promise<void>;
}

export interface DraftSendHandle {
  id: string;
  sent: () => void;
  failed: () => void;
}

const SAVE_DELAY_MS = 500;
/** As the outbox: the host remembers the ID of a message for a day. */
const RETRY_WINDOW_MS = 12 * 60 * 60 * 1000;
const EMPTY: Omit<Draft, "serverId"> = { text: "", files: [], sends: [] };

function draftKey(chat: DraftChat): string {
  return `${chat.kind}:${chat.serverId}:${chat.id}`;
}

function joined(...texts: string[]): string {
  return texts.filter((text) => text.trim()).join("\n");
}

/** The drafts of one account: text and files for each chat of each server, also after the app stopped. */
export class ComposerDraftStore {
  private drafts: Drafts = {};
  private readonly listeners = new Set<() => void>();
  private readonly lists = new Map<string, DraftAttachmentList>();
  private closed = false;
  private loaded = false;
  private loading: Promise<boolean> | null = null;
  private dirty = false;
  private writing: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private held: Promise<unknown> = Promise.resolve();
  private readonly deletedServers = new Set<string>();

  constructor(
    private readonly storage: DraftStorage | null,
    private readonly randomId: () => string,
    private readonly now: () => number = Date.now,
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** False when the saved drafts could not be read. Then nothing replaces them, and the next call tries again. */
  load(): Promise<boolean> {
    if (this.loaded || !this.storage) return Promise.resolve(this.loaded);
    this.loading ??= this.readSaved(this.storage).finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  private async readSaved(storage: DraftStorage): Promise<boolean> {
    let saved: Drafts;
    try {
      saved = decodeDrafts(await storage.load(), this.now());
    } catch {
      return false;
    }
    if (this.closed) return false;
    const typed = this.drafts;
    const next: Record<string, Draft> = { ...typed };
    for (const [key, draft] of Object.entries(saved)) {
      if (this.deletedServers.has(draft.serverId)) continue;
      const current = typed[key];
      next[key] = current
        ? { ...draft, text: joined(draft.text, current.text), sends: [...draft.sends, ...current.sends] }
        : draft;
    }
    this.loaded = true;
    this.drafts = next;
    this.publish();
    const used = Object.values(next).flatMap((draft) => draft.files.map((file) => file.fileName));
    await storage.removeOtherFiles(new Set(used)).catch(() => undefined);
    if (this.deletedServers.size) this.dirty = true;
    if (this.dirty) void this.flush();
    return true;
  }

  text(chat: DraftChat): string {
    return this.drafts[draftKey(chat)]?.text ?? "";
  }

  setText(chat: DraftChat, value: string | ((current: string) => string)): void {
    const current = this.text(chat);
    const text = typeof value === "function" ? value(current) : value;
    if (text === current) return;
    this.change(chat, { text });
    if (text) this.saveSoon();
    else void this.flush();
  }

  append(chat: DraftChat, text: string): void {
    this.setText(chat, (current) => (current.trim() ? `${current.trimEnd()}\n${text}` : text));
  }

  files(chat: DraftChat): readonly OutboxFile[] {
    return this.drafts[draftKey(chat)]?.files ?? [];
  }

  setFiles(chat: DraftChat, files: readonly OutboxFile[]): Promise<void> {
    this.change(chat, { files });
    return this.flush();
  }

  attachments(chat: DraftChat): DraftAttachmentList {
    const key = draftKey(chat);
    let list = this.lists.get(key);
    if (!list) {
      list = new DraftAttachmentList(this, { kind: chat.kind, serverId: chat.serverId, id: chat.id }, this.storage);
      this.lists.set(key, list);
    }
    return list;
  }

  /**
   * Takes the text out of the composer for a send without the outbox. The text stays saved until `sent`,
   * so it comes back after `failed` and after a stop of the app.
   */
  send(chat: DraftChat, text: string, fileIds: readonly string[]): DraftSendHandle {
    const earlier = this.sends(chat).filter((send) => this.now() - send.at < RETRY_WINDOW_MS);
    const repeated = earlier.find((send) => send.failed && send.text === text && sameIds(send.fileIds, fileIds));
    const send: DraftSend = repeated
      ? { ...repeated, failed: false }
      : { id: this.randomId(), text, fileIds, failed: false, at: this.now() };
    this.change(chat, { text: "", sends: [...earlier.filter((item) => item !== repeated), send] });
    void this.flush();
    return {
      id: send.id,
      sent: () => {
        this.change(chat, { sends: this.sends(chat).filter((item) => item.id !== send.id) });
        void this.flush();
      },
      failed: () => {
        if (this.closed) return;
        this.change(chat, {
          text: joined(text, this.text(chat)),
          sends: this.sends(chat).map((item) => (item.id === send.id ? { ...item, failed: true } : item)),
        });
        void this.flush();
      },
    };
  }

  /** True while files of the composer are on their way. They stay in the composer until the host has them. */
  sendsFiles(chat: DraftChat): boolean {
    return this.sends(chat).some((send) => !send.failed && send.fileIds.length > 0);
  }

  private sends(chat: DraftChat): readonly DraftSend[] {
    return this.drafts[draftKey(chat)]?.sends ?? [];
  }

  /** What the user wrote for a new thread while it started goes to the thread. */
  move(from: DraftChat, to: DraftChat): void {
    const text = this.text(from);
    const source = this.attachments(from);
    const files = source.get();
    if (text) {
      this.append(to, text);
      this.setText(from, "");
    }
    if (!files.length) return;
    const target = this.attachments(to);
    target.set([...target.get(), ...files]);
    void target.settled().then(() => source.remove(new Set(files.map((file) => file.id))));
  }

  /** The saved copy of the drafts does not change before this work ends. */
  holdSavesUntil(work: Promise<unknown>): void {
    this.held = Promise.allSettled([this.held, work]);
  }

  deleteServers(serverIds: ReadonlySet<string>): void {
    if (!this.loaded) for (const id of serverIds) this.deletedServers.add(id);
    for (const list of this.lists.values()) if (serverIds.has(list.chat.serverId)) list.set([]);
    const kept = Object.entries(this.drafts).filter(([, draft]) => !serverIds.has(draft.serverId));
    if (kept.length === Object.keys(this.drafts).length) return;
    const files = Object.values(this.drafts)
      .filter((draft) => serverIds.has(draft.serverId))
      .flatMap((draft) => draft.files);
    this.drafts = Object.fromEntries(kept);
    this.publish();
    void this.flush().then(async () => {
      for (const file of files) await this.storage?.removeFile(file.fileName).catch(() => undefined);
    });
  }

  private change(chat: DraftChat, patch: Partial<Draft>): void {
    if (this.closed) return;
    const key = draftKey(chat);
    const { [key]: current, ...rest } = this.drafts;
    const next: Draft = { ...EMPTY, ...current, ...patch, serverId: chat.serverId };
    this.drafts = next.text || next.files.length || next.sends.length ? { ...rest, [key]: next } : rest;
    this.dirty = true;
    this.publish();
  }

  private saveSoon(): void {
    this.timer ??= setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.storage) return Promise.resolve();
    this.writing ??= this.write(this.storage);
    return this.writing;
  }

  private async write(storage: DraftStorage): Promise<void> {
    try {
      if (!(await this.load())) return;
      while (this.dirty) {
        for (let held: Promise<unknown> | null = null; held !== this.held; ) {
          held = this.held;
          await held;
        }
        this.dirty = false;
        await storage.save({ version: 1, drafts: this.drafts });
      }
    } catch {
      this.dirty = true;
    } finally {
      this.writing = null;
    }
  }

  isSaved(): boolean {
    return this.loaded && !this.dirty;
  }

  /** Another account opens. The saved drafts of this one stay. */
  close(): Promise<void> {
    const saved = this.flush();
    this.closed = true;
    this.lists.clear();
    return saved;
  }

  /** The user signed out. */
  async erase(): Promise<void> {
    this.dirty = false;
    this.closed = true;
    this.drafts = {};
    this.lists.clear();
    this.publish();
    if (this.timer) clearTimeout(this.timer);
    await this.writing;
    await this.storage?.erase().catch(() => undefined);
  }

  isClosed(): boolean {
    return this.closed;
  }

  private publish(): void {
    for (const listener of this.listeners) listener();
  }
}

/** The files of a chat's draft. The content is in memory only while the chat is open, or when it could not be saved. */
export class DraftAttachmentList extends AttachmentList {
  private views = 0;
  private read = false;
  private work: Promise<void> = Promise.resolve();
  private readonly saved = new Map<string, OutboxFile>();
  private copies: ChatAttachment[] = [];

  constructor(
    private readonly drafts: ComposerDraftStore,
    readonly chat: DraftChat,
    private readonly storage: DraftStorage | null,
  ) {
    super();
  }

  override isLoading = (): boolean => !this.read && this.storage !== null && this.drafts.files(this.chat).length > 0;

  /** Reads the files for an open chat. Call the result when the chat closes. */
  open(): () => void {
    this.views += 1;
    void this.run(() => this.load());
    return () => {
      this.views -= 1;
      void this.run(async () => this.unload());
    };
  }

  override set(items: readonly ChatAttachment[]): void {
    super.set(items);
    void this.run(() => this.save());
  }

  /** Also works when the chat is closed and the files are only on the phone's disk. */
  override remove(ids: ReadonlySet<string>): void {
    super.remove(ids);
    if (this.read || !this.storage) return;
    void this.run(async () => {
      await this.load();
      super.set(this.get().filter((item) => !ids.has(item.id)));
      await this.save();
      this.unload();
    });
  }

  settled(): Promise<void> {
    return this.work;
  }

  private run(step: () => Promise<void>): Promise<void> {
    this.work = this.work.then(step).catch(() => undefined);
    return this.work;
  }

  private async load(): Promise<void> {
    if (this.read || !this.storage || this.drafts.isClosed() || !(await this.drafts.load())) return;
    const files = this.drafts.files(this.chat);
    if (files.length) this.publish();
    const read: ChatAttachment[] = [];
    for (const file of files) {
      try {
        read.push(await this.storage.readFile(file));
        this.saved.set(file.id, file);
      } catch {}
    }
    this.read = true;
    this.copies = read;
    if (files.length) super.set([...read, ...this.get()]);
  }

  private async save(): Promise<void> {
    if (!this.storage) return;
    await this.load();
    if (!this.read || this.drafts.isClosed()) return;
    const items = this.get();
    for (const item of items) {
      if (this.saved.has(item.id)) continue;
      const { id, name, mimeType, size, dimensions } = item;
      try {
        const fileName = await this.storage.writeFile(item);
        this.saved.set(id, { id, name, mimeType, size, fileName, ...(dimensions ? { dimensions } : {}) });
      } catch {}
    }
    await this.drafts.setFiles(
      this.chat,
      items.flatMap((item) => this.saved.get(item.id) ?? []),
    );
    if (!this.drafts.isSaved()) return;
    const kept = new Set(items.map((item) => item.id));
    for (const [id, file] of this.saved) {
      if (kept.has(id)) continue;
      this.saved.delete(id);
      await this.storage.removeFile(file.fileName).catch(() => undefined);
    }
  }

  private unload(): void {
    const items = this.get();
    const ids = items.map((item) => item.id);
    const savedIds = this.drafts.files(this.chat).map((file) => file.id);
    if (this.views || !this.read || !this.drafts.isSaved() || !sameIds(ids, savedIds)) return;
    if (this.drafts.sendsFiles(this.chat)) return;
    const kept = new Set(ids);
    for (const copy of this.copies) if (kept.has(copy.id)) this.storage?.dropCopy(copy);
    this.copies = [];
    this.saved.clear();
    this.read = false;
    super.set([]);
  }
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function decodeSend(value: unknown): DraftSend | null {
  if (
    !isDynamicRecord(value) ||
    !isString(value.id) ||
    !isString(value.text) ||
    !Array.isArray(value.fileIds) ||
    !value.fileIds.every(isString) ||
    !isBoolean(value.failed) ||
    typeof value.at !== "number"
  )
    return null;
  return { id: value.id, text: value.text, fileIds: value.fileIds, failed: value.failed, at: value.at };
}

function decodeDrafts(value: unknown, now: number): Drafts {
  if (!isDynamicRecord(value) || value.version !== 1 || !isDynamicRecord(value.drafts)) return {};
  const drafts: Record<string, Draft> = {};
  for (const [key, draft] of Object.entries(value.drafts)) {
    if (!isDynamicRecord(draft) || !isString(draft.serverId) || !isString(draft.text)) continue;
    const files = Array.isArray(draft.files) ? draft.files.flatMap((file) => decodeFile(file) ?? []) : [];
    const sends = Array.isArray(draft.sends) ? draft.sends.flatMap((send) => decodeSend(send) ?? []) : [];
    const stopped = sends.filter((send) => !send.failed).map((send) => send.text);
    const next: Draft = {
      serverId: draft.serverId,
      text: joined(...stopped, draft.text),
      files,
      sends: sends.filter((send) => now - send.at < RETRY_WINDOW_MS).map((send) => ({ ...send, failed: true })),
    };
    if (next.text || next.files.length || next.sends.length) drafts[key] = next;
  }
  return drafts;
}
