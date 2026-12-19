import type { ChatGuestView, TeamPerson } from "@codebot/contracts/ipc";
import { GROUP_CHAT_TYPING_TIMEOUT_MS } from "@codebot/contracts/team-protocol/group-chat-v1";
import {
  EMPTY_INVITED_CHAT,
  type InvitedChat,
  type InvitedChatFailure,
  invitedChatFailure,
  nextInvitedChatRetry,
} from "./invited-chat";

const STALL_MS = 10_000;

interface Timers {
  stall?: ReturnType<typeof setTimeout>;
  retry?: ReturnType<typeof setTimeout>;
  retryMs?: number;
  typing: Map<string, ReturnType<typeof setTimeout>>;
}

export interface InvitedChatReads {
  view(): Promise<ChatGuestView>;
  people(): Promise<readonly TeamPerson[]>;
  isCurrent(): boolean;
  readAgain(): void;
}

export class InvitedChatStore {
  readonly #chats = new Map<string, InvitedChat>();
  readonly #timers = new Map<string, Timers>();
  readonly #listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  get = (serverId: string): InvitedChat => this.#chats.get(serverId) ?? EMPTY_INVITED_CHAT;

  restore(serverId: string, view: ChatGuestView): void {
    if (!this.get(serverId).view) this.#set(serverId, { view });
  }

  async load(serverId: string, reads: InvitedChatReads): Promise<ChatGuestView | null> {
    const timers = this.#timersOf(serverId);
    clearTimeout(timers.retry);
    const first = this.get(serverId).view === null && this.get(serverId).failure === null;
    if (first) timers.stall ??= setTimeout(() => this.#set(serverId, { stalled: true }), STALL_MS);
    try {
      const view = await reads.view();
      if (!reads.isCurrent()) return null;
      this.#stopWaiting(timers);
      timers.retryMs = undefined;
      this.#set(serverId, { view, failure: null, stalled: false });
      void this.loadPeople(serverId, reads);
      return view;
    } catch (error) {
      if (!reads.isCurrent()) return null;
      this.#stopWaiting(timers);
      const failure = invitedChatFailure(error);
      this.fail(serverId, failure);
      if (failure === "waiting" || failure === "failed") {
        timers.retryMs = nextInvitedChatRetry(timers.retryMs);
        timers.retry = setTimeout(reads.readAgain, timers.retryMs);
      }
      return null;
    }
  }

  async loadPeople(serverId: string, reads: Pick<InvitedChatReads, "people" | "isCurrent">): Promise<void> {
    const people = await reads.people().catch(() => null);
    if (people && reads.isCurrent()) this.#set(serverId, { people });
  }

  fail(serverId: string, failure: InvitedChatFailure): void {
    this.#set(serverId, { failure, stalled: false });
  }

  setTyping(serverId: string, memberId: string, typing: boolean): void {
    const { typing: timers } = this.#timersOf(serverId);
    clearTimeout(timers.get(memberId));
    timers.delete(memberId);
    const others = this.get(serverId).typing.filter((id) => id !== memberId);
    if (!typing) {
      if (others.length !== this.get(serverId).typing.length) this.#set(serverId, { typing: others });
      return;
    }
    timers.set(
      memberId,
      setTimeout(() => this.setTyping(serverId, memberId, false), GROUP_CHAT_TYPING_TIMEOUT_MS),
    );
    if (!this.get(serverId).typing.includes(memberId)) this.#set(serverId, { typing: [...others, memberId] });
  }

  stop(serverId: string): void {
    const timers = this.#timers.get(serverId);
    if (!timers) return;
    this.#stopWaiting(timers);
    for (const timer of timers.typing.values()) clearTimeout(timer);
    this.#timers.delete(serverId);
    if (this.get(serverId).typing.length) this.#set(serverId, { typing: [] });
  }

  stopAll(): void {
    for (const serverId of [...this.#timers.keys()]) this.stop(serverId);
  }

  remove(serverId: string): void {
    this.stop(serverId);
    if (this.#chats.delete(serverId)) this.#publish();
  }

  #timersOf(serverId: string): Timers {
    let timers = this.#timers.get(serverId);
    if (!timers) {
      timers = { typing: new Map() };
      this.#timers.set(serverId, timers);
    }
    return timers;
  }

  #stopWaiting(timers: Timers): void {
    clearTimeout(timers.stall);
    clearTimeout(timers.retry);
    timers.stall = undefined;
    timers.retry = undefined;
  }

  #set(serverId: string, change: Partial<InvitedChat>): void {
    this.#chats.set(serverId, { ...this.get(serverId), ...change });
    this.#publish();
  }

  #publish(): void {
    for (const listener of this.#listeners) listener();
  }
}
