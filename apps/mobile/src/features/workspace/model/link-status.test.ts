import type { RemoteRecoveryStatus } from "@codebot/team-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLinkStatus, createOutageClock, QUIET_BREAK_MS, RECONNECTING_MS } from "./link-status";

const ONLINE: RemoteRecoveryStatus = { phase: "online", attempt: 0, remainingSeconds: 0 };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function status() {
  const shown: string[] = [];
  const held: boolean[] = [];
  const link = createLinkStatus({ show: (next) => shown.push(next.phase), hold: (value) => held.push(value) });
  link.recovery(ONLINE);
  return { link, shown, held };
}

describe("the status during a repair", () => {
  it("does not show a break of less than 5 s and holds new requests", () => {
    const { link, shown, held } = status();
    link.repairing(true);
    vi.advanceTimersByTime(QUIET_BREAK_MS - 1);
    link.repairing(false);
    vi.advanceTimersByTime(RECONNECTING_MS);
    expect(shown).toEqual(["online"]);
    expect(held).toEqual([true, false]);
  });

  it("shows a longer repair after 5 s and the end of the repair at once", () => {
    const { link, shown, held } = status();
    link.repairing(true);
    vi.advanceTimersByTime(QUIET_BREAK_MS);
    expect(shown).toEqual(["online", "connecting"]);
    expect(held).toEqual([true, false]);
    link.repairing(false);
    expect(shown).toEqual(["online", "connecting", "online"]);
  });

  it("counts the time of the repair in the 5 s of a drop", () => {
    const { link } = status();
    expect(link.quietTimeLeft()).toBe(QUIET_BREAK_MS);
    link.repairing(true);
    vi.advanceTimersByTime(2_000);
    expect(link.quietTimeLeft()).toBe(QUIET_BREAK_MS - 2_000);
    vi.advanceTimersByTime(20_000);
    expect(link.quietTimeLeft()).toBe(0);
  });

  it("does not count the time in the background", () => {
    const { link, shown } = status();
    link.repairing(true);
    vi.advanceTimersByTime(1_000);
    link.setActive(false);
    vi.advanceTimersByTime(10 * RECONNECTING_MS);
    link.setActive(true);
    vi.advanceTimersByTime(QUIET_BREAK_MS - 1);
    expect(shown).toEqual(["online"]);
    vi.advanceTimersByTime(1);
    expect(shown).toEqual(["online", "connecting"]);
  });
});

describe("the time before a server shows as offline", () => {
  it("is 60 s", () => {
    const expired = vi.fn();
    const clock = createOutageClock(expired);
    expect(clock.reconnecting()).toBe(false);
    clock.update(true);
    vi.advanceTimersByTime(RECONNECTING_MS - 1);
    clock.update(true);
    expect(clock.reconnecting()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledOnce();
    expect(clock.reconnecting()).toBe(false);
  });

  it("starts again after the server was online", () => {
    const expired = vi.fn();
    const clock = createOutageClock(expired);
    clock.update(true);
    vi.advanceTimersByTime(RECONNECTING_MS);
    clock.update(false);
    clock.update(true);
    expect(clock.reconnecting()).toBe(true);
    expect(expired).toHaveBeenCalledOnce();
  });

  it("starts again after the return from the background", () => {
    const expired = vi.fn();
    const clock = createOutageClock(expired);
    clock.update(true);
    clock.setActive(false);
    vi.advanceTimersByTime(10 * RECONNECTING_MS);
    expect(expired).not.toHaveBeenCalled();
    clock.setActive(true);
    expect(clock.reconnecting()).toBe(true);
    vi.advanceTimersByTime(RECONNECTING_MS);
    expect(expired).toHaveBeenCalledOnce();
  });
});
