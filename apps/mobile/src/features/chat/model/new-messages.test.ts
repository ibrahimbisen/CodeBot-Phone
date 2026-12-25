import { describe, expect, it } from "vitest";
import { newMessagesSince } from "./new-messages";

const message = (id: string, author: string, kind = "message") => ({ id, author, kind });
const messages = [
  message("1", "agent"),
  message("2", "user"),
  message("3", "agent", "thinking"),
  message("4", "agent"),
];

describe("newMessagesSince", () => {
  it("counts the agent answers after the message that you saw", () => {
    expect(newMessagesSince(messages, "1")).toBe(1);
  });

  it("counts nothing at the newest message or when the seen message is unknown", () => {
    expect(newMessagesSince(messages, "4")).toBe(0);
    expect(newMessagesSince(messages, "gone")).toBe(0);
    expect(newMessagesSince(messages, null)).toBe(0);
  });
});
