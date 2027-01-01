import type { ChatGuestView, TeamPerson } from "@codebot/contracts/ipc";
import { CHAT_GUEST_VIEW_CAPABILITY } from "@codebot/contracts/team-protocol/chat-guests-v1";
import { sourceText } from "@codebot/i18n/source";
import type { MobileServer, MobileServerDirectoryState } from "@/features/workspace/model/workspace-types";

const INVITED_CHAT_NAME_PREFIX = "Chat: ";

export function invitedChatName(serverName: string): string {
  return serverName.startsWith(INVITED_CHAT_NAME_PREFIX)
    ? serverName.slice(INVITED_CHAT_NAME_PREFIX.length)
    : serverName;
}

export function isInvitedChatHost(
  host: { name: string; role: string },
  capabilities: readonly string[] | undefined,
): boolean {
  if (host.role === "owner") return false;
  if (capabilities) return capabilities.includes(CHAT_GUEST_VIEW_CAPABILITY);
  return host.name.startsWith(INVITED_CHAT_NAME_PREFIX);
}

export type InvitedChatFailure = "removed" | "update" | "waiting" | "failed";
export type InvitedChatPhase = "connecting" | "ready" | "offline" | "silent" | InvitedChatFailure;

export interface InvitedChat {
  view: ChatGuestView | null;
  failure: InvitedChatFailure | null;
  stalled: boolean;
  people: readonly TeamPerson[];
  typing: readonly string[];
}

export const EMPTY_INVITED_CHAT: InvitedChat = { view: null, failure: null, stalled: false, people: [], typing: [] };

const REMOVED_MESSAGES: readonly string[] = [
  sourceText("error.chat.guestNotFound"),
  sourceText("error.chat.notInChat"),
];

export function invitedChatFailure(error: unknown): InvitedChatFailure {
  const message = error instanceof Error ? error.message : String(error);
  if (message === sourceText("error.chat.guestAppUpdate")) return "update";
  if (message === sourceText("error.backend.channelNotFound")) return "waiting";
  return REMOVED_MESSAGES.includes(message) ? "removed" : "failed";
}

export function invitedChatPhase(
  server: Pick<MobileServer, "state" | "resuming" | "initialConnectionPending">,
  chat: InvitedChat,
): InvitedChatPhase {
  if (chat.failure === "removed" || chat.failure === "update") return chat.failure;
  if (server.state === "error") return "update";
  if (server.state !== "online" && !server.resuming) return server.initialConnectionPending ? "connecting" : "offline";
  if (chat.failure) return chat.failure;
  if (chat.view) return "ready";
  return chat.stalled ? "silent" : "connecting";
}

/** A chat that is not in the list: it is gone only when the list was read. */
export function unlistedChatPhase(directory: MobileServerDirectoryState): InvitedChatPhase {
  return directory === "loading" ? "connecting" : directory === "error" ? "failed" : "removed";
}

export function invitedChatHost(chat: InvitedChat): TeamPerson | null {
  const name = chat.view?.hostName.trim();
  if (!name) return null;
  return chat.people.find((person) => person.name === name) ?? { memberId: `host:${name}`, name };
}

export const INVITED_CHAT_RETRY_MS = { first: 5_000, last: 30_000 } as const;

export function nextInvitedChatRetry(previous: number | undefined): number {
  return previous === undefined ? INVITED_CHAT_RETRY_MS.first : Math.min(previous * 2, INVITED_CHAT_RETRY_MS.last);
}
