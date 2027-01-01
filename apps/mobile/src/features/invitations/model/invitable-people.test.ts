import { describe, expect, it } from "vitest";
import { buildInviteRows, inviteTarget, mergeInvitablePeople } from "./invitable-people";

const NOBODY = new Set<string>();

function person(userId: string, name: string | null, email: string, known = false, unconfirmed = false) {
  return { userId, name, email, avatarUrl: null, known, unconfirmed };
}

function people(taken: ReadonlySet<string> = NOBODY) {
  return mergeInvitablePeople({
    directory: [
      person("u1", "Zoe Lake", "zoe@example.test", true),
      person("u2", "Ann Lee", "ann@example.test"),
      person("u3", "Me", "me@example.test"),
      person("u4", "Bob Stone", "bob@example.test", false, true),
    ],
    known: [],
    earlier: [],
    ownEmail: "ME@example.test",
    taken,
  });
}

describe("finding a person to invite", () => {
  it("shows known people first, and not yourself or people who are in already", () => {
    expect(people(new Set(["bob@example.test"])).map((entry) => entry.name)).toEqual(["Zoe Lake", "Ann Lee"]);
  });

  it("finds a person by a part of the name or email", () => {
    const find = (search: string) =>
      buildInviteRows({ members: [], people: people(), search, taken: NOBODY }).rows.map((row) => row.userId);
    expect(find("lee")).toEqual(["u2"]);
    expect(find("zoe@")).toEqual(["u1"]);
    expect(find("nobody")).toEqual([]);
  });

  it("offers a full email that nobody in the list has", () => {
    const { rows } = buildInviteRows({ members: [], people: people(), search: " New@Example.test ", taken: NOBODY });
    expect(rows).toMatchObject([{ kind: "typed", email: "new@example.test", userId: null }]);
  });

  it("says when the person is in already", () => {
    const taken = new Set(["ann@example.test"]);
    const found = buildInviteRows({ members: [], people: people(taken), search: "ann@example.test", taken });
    expect(found).toMatchObject({ rows: [], alreadyIn: true });
  });

  it("invites the typed email and not an account that has not confirmed it", () => {
    const search = "bob@example.test";
    const { rows, typedEmail } = buildInviteRows({ members: [], people: people(), search, taken: NOBODY });
    const [bob] = rows;
    if (!bob) throw new Error("Bob is missing.");
    expect(inviteTarget(bob, typedEmail)).toMatchObject({ userId: null, email: search });
    expect(inviteTarget(bob, null)).toMatchObject({ userId: "u4" });
  });
});
