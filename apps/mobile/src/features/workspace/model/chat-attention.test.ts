import { describe, expect, it } from "vitest";
import { activityLabel, elapsedLabel, newMessagesLabel, serverAttentionWords } from "./attention-words";
import {
  agentMark,
  channelMark,
  channelWaitReason,
  folderUnread,
  runTimeLabel,
  serverMark,
  unreadTimeLabel,
} from "./chat-attention";

const quiet = {
  waitReason: undefined,
  working: false,
  unreadCount: 0,
  unreadThreads: false,
  muted: false,
  place: "row",
} as const;

describe("agentMark", () => {
  it("puts needs you before working and working before unread", () => {
    const all = { ...quiet, waitReason: "approval", working: true, unreadCount: 3 } as const;
    expect(agentMark(all)).toMatchObject({ tone: "waiting", ring: "waiting", badge: { kind: "wait" } });
    expect(agentMark({ ...all, waitReason: undefined })).toMatchObject({
      tone: undefined,
      ring: "working",
      badge: undefined,
    });
  });

  it("shows unread as a ring in a row, with a number on pins and in the rail", () => {
    const unread = { ...quiet, unreadCount: 2 };
    expect(agentMark(unread)).toMatchObject({ tone: "unread", ring: "unread", badge: undefined });
    expect(agentMark({ ...unread, place: "pinned" })).toMatchObject({
      ring: "unread",
      badge: { kind: "unread", count: 2 },
    });
    expect(agentMark({ ...unread, place: "rail" })).toMatchObject({
      ring: undefined,
      badge: { kind: "unread", count: 2 },
    });
  });

  it("shows the working balls, not a ring, on pins and in the rail", () => {
    for (const place of ["pinned", "rail"] as const)
      expect(agentMark({ ...quiet, working: true, place })).toMatchObject({
        ring: undefined,
        badge: { kind: "working" },
      });
  });

  it("counts a muted chat only in gray, but keeps its question", () => {
    const muted = { ...quiet, muted: true, unreadCount: 4 };
    expect(agentMark(muted)).toMatchObject({ tone: undefined, ring: undefined, badge: { kind: "muted", count: 4 } });
    expect(agentMark({ ...muted, waitReason: "question" }).tone).toBe("waiting");
  });

  it("marks unread threads without a number and clears when all is read", () => {
    expect(agentMark({ ...quiet, unreadThreads: true }).tone).toBe("unread");
    expect(agentMark(quiet)).toEqual({ tone: undefined, ring: undefined, badge: undefined, working: false });
  });
});

describe("group chats and folders", () => {
  it("marks a group chat as the desktop does", () => {
    expect(channelMark({ waitReason: undefined, unreadCount: 1, muted: false, place: "row" })).toMatchObject({
      tone: "unread",
      ring: "unread",
      badge: undefined,
    });
  });

  it("finds the request of an agent that works for the group chat", () => {
    const threads = [{ agentId: "a", threadId: "t1" }];
    const requests = [
      { agentId: "a", threadId: "other", reason: "question" as const },
      { agentId: "a", threadId: "t1", reason: "approval" as const },
    ];
    expect(channelWaitReason(threads, requests)).toBe("approval");
    expect(channelWaitReason(undefined, requests)).toBeUndefined();
  });

  it("counts the unread chats of a folder and grays a muted folder", () => {
    expect(
      folderUnread([
        { id: "a", unread: true, muted: true },
        { id: "b", unread: true, muted: false },
        { id: "c", unread: false, muted: false },
      ]),
    ).toEqual({ count: 1, muted: false, first: "b" });
    expect(folderUnread([{ id: "a", unread: true, muted: true }])).toEqual({ count: 1, muted: true, first: null });
  });
});

describe("serverMark", () => {
  it("shows the number of waiting chats before unread chats, up to 9+", () => {
    expect(serverMark({ waiting: 2, unread: 5, working: true })).toEqual({ ring: "color", badge: "2", waiting: true });
    expect(serverMark({ waiting: 0, unread: 12, working: false })).toEqual({
      ring: "color",
      badge: "9+",
      waiting: false,
    });
    expect(serverMark({ waiting: 0, unread: 0, working: true }).ring).toBe("working");
    expect(serverMark({ waiting: 0, unread: 0, working: false }).ring).toBeUndefined();
  });

  it("says the words of the desktop", () => {
    expect(serverAttentionWords({ unread: 2, waiting: 1, working: true })).toBe("2 new answers, 1 needs you");
    expect(serverAttentionWords({ unread: 0, waiting: 0, working: true })).toBe("agents work");
    expect(newMessagesLabel(1)).toBe("1 new message");
  });
});

describe("times and labels", () => {
  const now = Date.parse("2026-01-02T12:00:00Z");

  it("writes the age of an unread message as the desktop does", () => {
    expect(unreadTimeLabel("2026-01-02T11:59:30Z", now)).toBe("now");
    expect(unreadTimeLabel("2026-01-02T11:58:00Z", now)).toBe("2 min");
    expect(unreadTimeLabel("2026-01-02T09:00:00Z", now)).toBe("3 h");
    expect(unreadTimeLabel("2025-12-30T09:00:00Z", now)).toBeNull();
  });

  it("writes the run time", () => {
    expect(runTimeLabel("2026-01-02T11:59:40Z", now)).toBe("<1 min");
    expect(runTimeLabel("2026-01-02T11:49:00Z", now)).toBe("11 min");
    expect(runTimeLabel(null, now)).toBe("");
  });

  it("keeps one activity label for one turn and shows the time after 5 seconds", () => {
    expect(activityLabel("turn-1")).toBe(activityLabel("turn-1"));
    expect(new Set(Array.from({ length: 200 }, (_, index) => activityLabel(`turn-${index}`))).size).toBe(10);
    expect(elapsedLabel(4_000)).toBeNull();
    expect(elapsedLabel(65_000)).toBe("1m 5s");
  });
});
