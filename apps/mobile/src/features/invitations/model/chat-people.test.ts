import type { ChannelInvitation, ChannelInvitations } from "@codebot/contracts/chat-invitations";
import type { ChannelGuests, ChannelPerson } from "@codebot/contracts/ipc";
import { mobileTranslateFor } from "@codebot/i18n/mobile";
import { describe, expect, it, vi } from "vitest";
import { type ChatPeoplePort, createChatPeople } from "./chat-people";
import type { InviteRow } from "./invitable-people";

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

function member(id: string): InviteRow {
  return { ...ANN, key: `member:${id}`, kind: "member", memberId: id, userId: null, email: null, name: id };
}

const RIGHTS = { mayAskAgents: false, canManage: true, canSetAgents: true };

const INVITATION: ChannelInvitation = {
  inviteId: "i1",
  email: "ann@example.test",
  userId: "u1",
  name: "Ann",
  expiresAt: "2030-01-01T00:00:00.000Z",
  expired: false,
  showEarlier: false,
  state: "sent",
  stateAt: 1,
  delivery: "app",
};

function setup(options: { invitations?: boolean; guests?: boolean } = { invitations: true, guests: true }) {
  let people: ChannelPerson[] = [{ memberId: "me", since: 4 }];
  let invites: ChannelInvitation[] = [];
  let guests = [{ memberId: "guest", name: "Guest" }];
  const answer = (): ChannelInvitations => ({ ...RIGHTS, invites, guests });
  const invitations = vi.fn<NonNullable<ChatPeoplePort["invitations"]>>(async (input) => {
    if (input.action === "invite") invites = [INVITATION];
    if (input.action === "cancel") invites = [];
    return answer();
  });
  const oldCall = vi.fn<NonNullable<ChatPeoplePort["guests"]>>(async (input): Promise<ChannelGuests> => {
    if (input.action === "remove") guests = [];
    const { inviteId, email, expiresAt, expired, showEarlier } = INVITATION;
    const made = input.action === "invite";
    return {
      ...RIGHTS,
      guests,
      invites: made ? [{ inviteId, email, expiresAt, expired, showEarlier, inviteUrl: "https://link.test" }] : [],
    };
  });
  const setPeople = vi.fn(async (next: ChannelPerson[]) => {
    await Promise.resolve();
    people = next;
  });
  const refreshChat = vi.fn(async () => undefined);
  const model = createChatPeople({
    channelId: "c1",
    port: {
      people: async () => [{ memberId: "me", name: "Me" }],
      setPeople,
      ...(options.invitations ? { invitations } : {}),
      ...(options.guests ? { guests: oldCall } : {}),
    },
    current: () => people,
    refreshChat,
  });
  return { model, invitations, oldCall, setPeople, refreshChat, people: () => people };
}

describe("inviting people to a chat", () => {
  it("invites a person by name and takes the invitation back", async () => {
    const { model, invitations } = setup();
    await model.load();
    await expect(model.invite(ANN, true)).resolves.toBe("invited");
    expect(invitations).toHaveBeenLastCalledWith({
      channelId: "c1",
      action: "invite",
      userId: "u1",
      showEarlier: true,
    });
    expect(model.stateOf(ANN)).toMatchObject({ phase: "invited", link: null });
    await expect(model.undo(ANN)).resolves.toBe(true);
    expect(model.stateOf(ANN).phase).toBe("idle");
  });

  it("uses the email and the link on a computer with the older call", async () => {
    const { model, oldCall } = setup({ guests: true });
    await model.load();
    expect(model.snapshot().canInvite).toBe(true);
    await model.invite(ANN, false);
    expect(oldCall).toHaveBeenLastCalledWith({
      channelId: "c1",
      action: "invite",
      email: "ann@example.test",
      showEarlier: false,
    });
    expect(model.stateOf(ANN)).toMatchObject({ phase: "invited", link: "https://link.test" });
  });

  it("uses the older call when the newer one does not work", async () => {
    const { model, invitations, oldCall } = setup();
    invitations.mockRejectedValue(new Error("The account service is too old."));
    await model.load();
    expect(model.snapshot()).toMatchObject({ canInvite: true, error: null });
    await model.invite(ANN, false);
    expect(oldCall).toHaveBeenLastCalledWith(expect.objectContaining({ action: "invite" }));
  });

  it("does not offer invitations on a computer that has none of the calls", async () => {
    const { model } = setup({});
    await model.load();
    expect(model.snapshot()).toMatchObject({ canInvite: false, error: null, loading: false });
  });

  it("adds members one after the other, so that no person is lost", async () => {
    const { model, people, refreshChat } = setup();
    await model.load();
    await expect(Promise.all([model.invite(member("a"), false), model.invite(member("b"), true)])).resolves.toEqual([
      "added",
      "added",
    ]);
    expect(people()).toEqual([{ memberId: "me", since: 4 }, { memberId: "a" }, { memberId: "b", since: "start" }]);
    expect(refreshChat).toHaveBeenCalledTimes(2);
  });

  it("goes on after a change that failed", async () => {
    const { model, setPeople, people } = setup();
    await model.load();
    setPeople.mockRejectedValueOnce(new Error("Someone else changed the people."));
    await expect(model.invite(member("a"), false)).resolves.toBeNull();
    expect(model.stateOf(member("a"))).toMatchObject({ phase: "idle", error: "Someone else changed the people." });
    await model.invite(member("b"), false);
    expect(people().map((person) => person.memberId)).toEqual(["me", "b"]);
  });

  it("says why an invitation was refused", async () => {
    const { model, invitations } = setup();
    await model.load();
    invitations.mockRejectedValueOnce(Object.assign(new Error("English"), { code: "invite_declined" }));
    await expect(model.invite(ANN, false)).resolves.toBeNull();
    expect(model.stateOf(ANN).error).toBe(t("chat-invitations.add.declined", { name: "Ann" }));
  });

  it("removes a guest with the guest call, and a member with the list", async () => {
    const { model, oldCall, people } = setup();
    await model.load();
    await model.invite(member("a"), false);
    await expect(model.remove("guest")).resolves.toBe(true);
    expect(oldCall).toHaveBeenLastCalledWith({ channelId: "c1", action: "remove", memberId: "guest" });
    await expect(model.remove("a")).resolves.toBe(true);
    expect(people().map((person) => person.memberId)).toEqual(["me"]);
    expect(model.stateOf(member("a")).phase).toBe("idle");
  });
});
