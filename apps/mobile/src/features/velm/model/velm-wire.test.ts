import { describe, expect, it } from "vitest";
import { velmRefreshDelay } from "./velm-wire";

describe("velmRefreshDelay", () => {
  it("does not poll when the screen is not visible", () => {
    expect(velmRefreshDelay(false, 0)).toBe(false);
    expect(velmRefreshDelay(false, 5)).toBe(false);
  });

  it("polls every 15 s, and backs off after errors up to 2 minutes", () => {
    expect(velmRefreshDelay(true, 0)).toBe(15_000);
    expect(velmRefreshDelay(true, 1)).toBe(30_000);
    expect(velmRefreshDelay(true, 2)).toBe(60_000);
    expect(velmRefreshDelay(true, 3)).toBe(120_000);
    expect(velmRefreshDelay(true, 50)).toBe(120_000);
  });
});
