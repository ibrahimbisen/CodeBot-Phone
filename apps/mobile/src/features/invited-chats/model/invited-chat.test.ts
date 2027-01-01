import type { ChatGuestView } from "@codebot/contracts/ipc";
import { CHAT_GUEST_VIEW_CAPABILITY } from "@codebot/contracts/team-protocol/chat-guests-v1";
import { sourceText } from "@codebot/i18n/source";
import { describe, expect, it } from "vitest";
import {
  EMPTY_INVITED_CHAT,
  invitedChatFailure,
  invitedChatName,
  invitedChatPhase,
  isInvitedChatHost,
  nextInvitedChatRetry,
  unlistedChatPhase,
} from "./invited-chat";

const view: ChatGuestView = {
  channelId: "c",
  memberId: "m",
  chatName: "Book club",
  hostName: "Ada",
  mayAskAgents: false,
  agents: [],
};
const online = { state: "online", initialConnectionPending: false } as const;

describe("which address is a chat of another person", () => {
  it("uses the name before the first connection and the capabilities after it", () => {
    expect(isInvitedChatHost({ name: "Chat: Book club", role: "member" }, undefined)).toBe(true);
    expect(isInvitedChatHost({ name: "Book club", role: "member" }, undefined)).toBe(false);
    expect(isInvitedChatHost({ name: "Chat: Book club", role: "member" }, ["channel-chats"])).toBe(false);
    expect(isInvitedChatHost({ name: "Book club", role: "member" }, [CHAT_GUEST_VIEW_CAPABILITY])).toBe(true);
  });
  it("never hides a server that the person owns", () => {
    expect(isInvitedChatHost({ name: "Chat: Mine", role: "owner" }, [CHAT_GUEST_VIEW_CAPABILITY])).toBe(false);
  });
  it("shows the chat name without the prefix", () => {
    expect(invitedChatName("Chat: Book club")).toBe("Book club");
  });
});

describe("what the chat shows", () => {
  it("says offline instead of connecting when the first wait is over", () => {
    expect(invitedChatPhase({ state: "connecting", initialConnectionPending: true }, EMPTY_INVITED_CHAT)).toBe(
      "connecting",
    );
    expect(invitedChatPhase({ state: "connecting", initialConnectionPending: false }, EMPTY_INVITED_CHAT)).toBe(
      "offline",
    );
    expect(
      invitedChatPhase({ state: "offline", initialConnectionPending: false }, { ...EMPTY_INVITED_CHAT, view }),
    ).toBe("offline");
  });
  it("stops the spinner when the host does not answer", () => {
    expect(invitedChatPhase(online, EMPTY_INVITED_CHAT)).toBe("connecting");
    expect(invitedChatPhase(online, { ...EMPTY_INVITED_CHAT, stalled: true })).toBe("silent");
    expect(invitedChatPhase(online, { ...EMPTY_INVITED_CHAT, view })).toBe("ready");
  });
  it("keeps the end of the invitation, also when the host is offline", () => {
    expect(
      invitedChatPhase(
        { state: "offline", initialConnectionPending: false },
        { ...EMPTY_INVITED_CHAT, view, failure: "removed" },
      ),
    ).toBe("removed");
  });
  it("reads the reason from the answer of the host", () => {
    expect(invitedChatFailure(new Error(sourceText("error.chat.guestNotFound")))).toBe("removed");
    expect(invitedChatFailure(new Error(sourceText("error.backend.channelNotFound")))).toBe("waiting");
    expect(invitedChatFailure(new Error(sourceText("error.chat.guestAppUpdate")))).toBe("update");
    expect(invitedChatFailure(new Error("other"))).toBe("failed");
  });
  it("tries again later and later, to 30 seconds", () => {
    expect([undefined, 5_000, 20_000, 30_000].map(nextInvitedChatRetry)).toEqual([5_000, 10_000, 30_000, 30_000]);
  });
});

describe("a chat that is not in the list", () => {
  it("is gone only when the list was read", () => {
    expect(unlistedChatPhase("loading")).toBe("connecting");
    expect(unlistedChatPhase("error")).toBe("failed");
    expect(unlistedChatPhase("ready")).toBe("removed");
  });
});
