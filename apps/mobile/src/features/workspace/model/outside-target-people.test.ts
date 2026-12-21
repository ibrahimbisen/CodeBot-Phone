import { describe, expect, it } from "vitest";
import { directSender, peoplePushTarget, personChat } from "./outside-target";

describe("peoplePushTarget", () => {
  it("opens a group chat for the push of a group chat message and the server for a direct message", () => {
    expect(peoplePushTarget("chat-message")).toBe("channel");
    expect(peoplePushTarget("direct-message")).toBe("direct");
  });

  it("keeps the agent pushes as they are", () => {
    expect(peoplePushTarget("reply")).toBeUndefined();
    expect(peoplePushTarget(undefined)).toBeUndefined();
    expect(peoplePushTarget("toString")).toBeUndefined();
  });
});

describe("personChat", () => {
  const chat = (id: string, people: string[], extra: object = {}) => ({
    id,
    talk: "people",
    members: [],
    people: people.map((memberId) => ({ memberId })),
    ...extra,
  });

  it("finds the chat of people with the sender and no agents", () => {
    const channels = [
      chat("group", ["m-sender", "m-me", "m-other"]),
      chat("agents", ["m-sender"], { members: [{ agentId: "a1" }] }),
      chat("old", ["m-sender"], { archived: true }),
      chat("mehmet", ["m-sender"]),
    ];
    expect(personChat(channels, "m-sender", true)).toBe("mehmet");
    expect(personChat(channels, "m-nobody", true)).toBeNull();
  });

  it("finds the chat with the owner for a member, only when there is one", () => {
    expect(personChat([chat("with-owner", ["m-me"])], "m-owner", false)).toBe("with-owner");
    expect(personChat([chat("one", ["m-me"]), chat("two", ["m-me"])], "m-owner", false)).toBeNull();
    expect(personChat([chat("with-owner", ["m-me"])], "m-owner", true)).toBeNull();
  });

  it("reads the sender of a direct message push", () => {
    expect(directSender("direct:m-sender")).toBe("m-sender");
    expect(directSender("direct:")).toBeNull();
    expect(directSender("agent-1")).toBeNull();
  });
});
