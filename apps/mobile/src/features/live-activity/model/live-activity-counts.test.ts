import { describe, expect, it } from "vitest";
import { openAppStaleDate, runningSubagents } from "./live-activity-counts";

describe("runningSubagents", () => {
  it("uses the number of the event first", () => {
    expect(runningSubagents(6, 2)).toBe(6);
    expect(runningSubagents(0, 2)).toBe(0);
  });

  it("uses the answer of the host when the event has no number", () => {
    expect(runningSubagents(undefined, 6)).toBe(6);
    expect(runningSubagents(null, 6)).toBe(6);
    expect(runningSubagents(null, undefined)).toBe(1);
    expect(runningSubagents(undefined, undefined)).toBe(0);
  });
});

describe("openAppStaleDate", () => {
  it("is 10 to 15 minutes away and changes each 5 minutes only", () => {
    const start = Date.UTC(2026, 11, 18, 20, 51, 0);
    const date = openAppStaleDate(start).getTime();
    expect(date - start).toBe(14 * 60 * 1000);
    expect(openAppStaleDate(start + 4 * 60 * 1000).getTime()).toBe(date);
    expect(openAppStaleDate(start + 5 * 60 * 1000).getTime()).toBe(date + 5 * 60 * 1000);
  });
});
