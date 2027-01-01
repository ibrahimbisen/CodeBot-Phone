import { expect, it } from "vitest";
import { onlyInvited } from "./onboarding-place";

it("shows the chats of other people in place of the first steps only when there is no own server", () => {
  expect(onlyInvited([], ["chat"])).toBe(true);
  expect(onlyInvited(["server"], ["chat"])).toBe(false);
  expect(onlyInvited([], [])).toBe(false);
});
