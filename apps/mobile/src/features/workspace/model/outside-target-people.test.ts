import { describe, expect, it } from "vitest";
import { peoplePushTarget } from "./outside-target";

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
