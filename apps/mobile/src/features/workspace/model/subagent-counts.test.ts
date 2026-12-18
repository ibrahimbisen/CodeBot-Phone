import { describe, expect, it as test } from "vitest";
import { agentBadgeCount, sameSubagentCounts, subagentCountsOf } from "./subagent-counts";

describe("agentBadgeCount", () => {
  test("adds the running threads to the reported subagents", () => {
    expect(agentBadgeCount(2, 0, 1)).toBe(3);
  });
  test("counts the loaded subagents when the host gives no number", () => {
    expect(agentBadgeCount(null, 4, 1)).toBe(5);
  });
  test("shows nothing when the host reports zero subagents and no thread runs", () => {
    expect(agentBadgeCount(0, 0, 0)).toBeUndefined();
  });
  test("shows only threads without a subagent turn", () => {
    expect(agentBadgeCount(undefined, 0, 2)).toBe(2);
    expect(agentBadgeCount(undefined, 0, 0)).toBeUndefined();
  });
});

describe("subagentCountsOf", () => {
  test("keeps a turn without a count as null and compares by value", () => {
    const counts = subagentCountsOf([
      { agentId: "a", turnId: "t", running: 2 },
      { agentId: "b", turnId: "u" },
    ]);
    expect(counts).toEqual({ a: 2, b: null });
    expect(sameSubagentCounts({ a: 2, b: null }, counts)).toBe(true);
    expect(sameSubagentCounts(undefined, {})).toBe(true);
    expect(sameSubagentCounts({ a: 1 }, counts)).toBe(false);
  });
});
