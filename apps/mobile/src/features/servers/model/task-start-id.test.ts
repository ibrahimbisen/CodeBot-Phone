import { retryOperationIds } from "@codebot/team-client/retry-operation-id";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function ids() {
  let count = 0;
  return retryOperationIds(() => `id-${++count}`);
}

describe("retryOperationIds", () => {
  it("gives each failed request its first ID again, also after another request failed", () => {
    const next = ids();
    const first = next(["server", "agent", "one"]);
    const second = next(["server", "agent", "two"]);
    first.failed();
    second.failed();
    expect(next(["server", "agent", "one"]).id).toBe(first.id);
    expect(next(["server", "agent", "two"]).id).toBe(second.id);
  });

  it("gives a new ID after a request that did not fail", () => {
    const next = ids();
    const first = next("same");
    expect(next("same").id).not.toBe(first.id);
  });

  it("gives a new ID when the retry comes too late", () => {
    const next = ids();
    const first = next("same");
    first.failed();
    vi.advanceTimersByTime(10 * 60_000);
    expect(next("same").id).not.toBe(first.id);
  });
});
