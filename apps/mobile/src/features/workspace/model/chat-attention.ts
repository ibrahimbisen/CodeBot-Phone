import type { MobileAgentWaitReason } from "./agent-activity";

/**
 * The working and unread marks of the desktop sidebar (`sidebar-agent-states.ts`, `sidebar-attention.ts`
 * and `SidebarAgentRow.tsx` in the desktop app). Keep the two apps the same: change the desktop first.
 */

/** `row` is a chat row, `pinned` a pinned tile, `rail` the narrow list of avatars (the folded sidebar). */
export type ChatMarkPlace = "row" | "pinned" | "rail";

export type ChatTone = "waiting" | "unread";

export type ChatBadge =
  | { kind: "wait"; reason: MobileAgentWaitReason }
  | { kind: "working" }
  | { kind: "unread"; count: number }
  | { kind: "muted"; count: number };

export interface ChatMark {
  /** Colors the row, the name and the time. */
  tone: ChatTone | undefined;
  /** The ring around the avatar. */
  ring: ChatTone | "working" | undefined;
  /** The mark on the corner of the avatar. */
  badge: ChatBadge | undefined;
  working: boolean;
}

export interface AgentMarkInput {
  waitReason: MobileAgentWaitReason | undefined;
  working: boolean;
  unreadCount: number;
  unreadThreads: boolean;
  muted: boolean;
  place: ChatMarkPlace;
}

/** Needs you goes before working, and working goes before unread. A muted chat only counts in gray. */
export function agentMark({ waitReason, working, unreadCount, unreadThreads, muted, place }: AgentMarkInput): ChatMark {
  const ringed = place !== "rail";
  if (waitReason)
    return {
      tone: "waiting",
      ring: ringed ? "waiting" : undefined,
      badge: { kind: "wait", reason: waitReason },
      working,
    };
  if (working)
    return {
      tone: undefined,
      ring: place === "row" ? "working" : undefined,
      badge: place === "row" ? undefined : { kind: "working" },
      working,
    };
  if (unreadCount <= 0 && !unreadThreads) return { tone: undefined, ring: undefined, badge: undefined, working };
  if (muted) return { tone: undefined, ring: undefined, badge: { kind: "muted", count: unreadCount }, working };
  return {
    tone: "unread",
    ring: ringed ? "unread" : undefined,
    badge: place === "row" ? undefined : { kind: "unread", count: unreadCount },
    working,
  };
}

export interface ChannelMarkInput {
  waitReason: MobileAgentWaitReason | undefined;
  unreadCount: number;
  muted: boolean;
  place: ChatMarkPlace;
}

/** A group chat has no working ring on the desktop: its preview line says that it works. */
export function channelMark({ waitReason, unreadCount, muted, place }: ChannelMarkInput): ChatMark {
  return agentMark({ waitReason, working: false, unreadCount, unreadThreads: false, muted, place });
}

export interface ChannelWaitRequest {
  agentId: string;
  threadId?: string | undefined;
  reason: MobileAgentWaitReason;
}

/** The first request of an agent that works for this group chat (`sidebarChannelWaits` of the desktop). */
export function channelWaitReason(
  threads: readonly { agentId: string; threadId: string }[] | undefined,
  requests: readonly ChannelWaitRequest[],
): MobileAgentWaitReason | undefined {
  if (!threads?.length) return undefined;
  return requests.find((request) =>
    threads.some((thread) => thread.agentId === request.agentId && thread.threadId === request.threadId),
  )?.reason;
}

export interface FolderChat {
  id: string;
  unread: boolean;
  muted: boolean;
}

/** The unread chats of a closed folder: their number, and gray when all of them are muted. */
export function folderUnread(chats: readonly FolderChat[]): { count: number; muted: boolean; first: string | null } {
  const unread = chats.filter((chat) => chat.unread);
  const loud = unread.filter((chat) => !chat.muted);
  return {
    count: loud.length || unread.length,
    muted: loud.length === 0 && unread.length > 0,
    first: loud[0]?.id ?? null,
  };
}

export interface ServerMarkInput {
  waiting: number;
  unread: number;
  working: boolean;
}

export interface ServerMark {
  ring: "waiting" | "color" | "working" | undefined;
  badge: string;
  waiting: boolean;
}

const SERVER_BADGE_LIMIT = 9;

/** The marks on a server picture (`ServerAttention.tsx`): the ring and the number of chats, or the turning arc. */
export function serverMark({ waiting, unread, working }: ServerMarkInput): ServerMark {
  const chats = waiting + unread;
  const count = waiting || unread;
  return {
    ring: chats > 0 ? "color" : working ? "working" : undefined,
    badge: chats === 0 ? "" : count > SERVER_BADGE_LIMIT ? `${SERVER_BADGE_LIMIT}+` : String(count),
    waiting: waiting > 0,
  };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The age of an unread message: "now", "5 min", "2 h". After one day the normal date shows. */
export function unreadTimeLabel(updatedAt: string | null, now: number): string | null {
  const time = updatedAt ? Date.parse(updatedAt) : Number.NaN;
  if (!Number.isFinite(time)) return null;
  const age = Math.max(0, now - time);
  if (age < MINUTE) return "now";
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min`;
  if (age < DAY) return `${Math.floor(age / HOUR)} h`;
  return null;
}

/** How long the current run works: "<1 min", "5 min", "2 h". */
export function runTimeLabel(startedAt: string | null | undefined, now: number): string {
  const time = startedAt ? Date.parse(startedAt) : Number.NaN;
  if (!Number.isFinite(time)) return "";
  const age = Math.max(0, now - time);
  if (age < MINUTE) return "<1 min";
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min`;
  return `${Math.floor(age / HOUR)} h`;
}
