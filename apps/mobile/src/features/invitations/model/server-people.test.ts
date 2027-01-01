import type { SentChatInvitation } from "@codebot/contracts/chat-invitations";
import { mobileTranslateFor } from "@codebot/i18n/mobile";
import { describe, expect, it, vi } from "vitest";
import type { InviteRow } from "./invitable-people";
import { createServerPeople, shownServerInvitations } from "./server-people";

const t = mobileTranslateFor("en");

vi.mock("@/shared/lib/text", async () => {
  const { mobileTranslateFor: translate } = await import("@codebot/i18n/mobile");
  return {
    currentText: () => ({
      t: translate("en"),
      errorMessage: (error: unknown, fallback: string) => (error instanceof Error && error.message) || fallback,
    }),
  };
});

const ANN: InviteRow = {
  key: "person:u1",
  kind: "person",
  memberId: null,
  userId: "u1",
  email: "ann@example.test",
  name: "Ann",
  avatarUrl: null,
  group: "known",
  unconfirmed: false,
};

function sent(patch: Partial<SentChatInvitation> = {}): SentChatInvitation {
  return {
    kind: "server",
    role: "member",
    inviteId: "i1",
    email: "ann@example.test",
    userId: "u1",
    name: "Ann",
    state: "sent",
    stateAt: 1,
    createdAt: 1,
    expiresAt: 1_000,
    delivery: "app",
    ...patch,
  };
}

function setup(inviteUrl: string | null = null) {
  let list: SentChatInvitation[] | null = [];
  const service = {
    serverInvitations: vi.fn(async () => list),
    inviteToServer: vi.fn(async () => {
      list = [sent({ delivery: inviteUrl ? "link" : "app" })];
      return { inviteId: "i1", inviteUrl };
    }),
  };
  const revoke = vi.fn(async () => {
    list = [];
  });
  const host = { hostId: "h1", devicePublicKey: "key" };
  const people = createServerPeople({ host, service, revoke, now: () => 10 });
  const setList = (next: SentChatInvitation[] | null) => {
    list = next;
  };
  return { people, service, revoke, setList, host };
}

describe("inviting people by name to a server", () => {
  it("invites with the role, shows it, and takes it back", async () => {
    const { people, service, revoke, host } = setup();
    await people.load();
    expect(people.snapshot().supported).toBe(true);
    await expect(people.invite(ANN, "admin")).resolves.toBe(true);
    expect(service.inviteToServer).toHaveBeenCalledWith(host, "admin", { userId: "u1" });
    expect(people.stateOf(ANN)).toMatchObject({ phase: "invited", link: null });
    await expect(people.undo(ANN)).resolves.toBe(true);
    expect(revoke).toHaveBeenCalledWith("i1");
    expect(people.stateOf(ANN).phase).toBe("idle");
  });

  it("gives the link of a person who does not use the app", async () => {
    const { people } = setup("codebot://join?x");
    await people.invite({ ...ANN, kind: "typed", userId: null }, "member");
    expect(people.stateOf(ANN).link).toBe("codebot://join?x");
    expect(people.snapshot().links).toEqual({ i1: "codebot://join?x" });
  });

  it("does not send a second invitation while the first one is open", async () => {
    const { people, service, setList } = setup();
    setList([sent()]);
    await people.load();
    await expect(people.invite(ANN, "member")).resolves.toBe(false);
    const other = setup();
    await Promise.all([other.people.invite(ANN, "member"), other.people.invite(ANN, "member")]);
    expect(service.inviteToServer).not.toHaveBeenCalled();
    expect(other.service.inviteToServer).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["invite_limit_reached", t("chat-invitations.add.limit")],
    ["rate_limited", t("chat-invitations.add.limit")],
    ["invite_declined", t("chat-invitations.add.declined", { name: "Ann" })],
    ["already_joined", t("chat-invitations.server.alreadyIn")],
  ])("says why %s stops it, and lets the user try again", async (code, text) => {
    const { people, service } = setup();
    service.inviteToServer.mockRejectedValueOnce(Object.assign(new Error("English text"), { code }));
    await expect(people.invite(ANN, "member")).resolves.toBe(false);
    expect(people.stateOf(ANN)).toMatchObject({ phase: "idle", error: text });
    await expect(people.invite(ANN, "member")).resolves.toBe(true);
  });

  it("keeps an invitation that could not be taken back", async () => {
    const { people, revoke } = setup();
    await people.invite(ANN, "member");
    revoke.mockRejectedValueOnce(new Error("No connection"));
    await expect(people.undo(ANN)).resolves.toBe(false);
    expect(people.stateOf(ANN).phase).toBe("invited");
    expect(people.snapshot().error).toBe("No connection");
  });

  it("knows a service that is too old, and does not mix it up with a failed read", async () => {
    const { people, service, setList } = setup();
    service.serverInvitations.mockRejectedValueOnce(new Error("No connection"));
    await people.load();
    expect(people.snapshot()).toMatchObject({ supported: undefined, error: "No connection" });
    setList(null);
    await people.load();
    expect(people.snapshot()).toMatchObject({ supported: false, error: null });
  });

  it("does not list a person who joined and left again", () => {
    const joined = sent({ state: "joined" });
    expect(shownServerInvitations([joined], new Set())).toEqual([]);
    expect(shownServerInvitations([joined], new Set(["ann@example.test"]))).toEqual([joined]);
  });
});
