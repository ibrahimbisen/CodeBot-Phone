import { describe, expect, it, vi } from "vitest";
import type { MobileServer } from "./workspace-types";

vi.mock("./server-order", () => ({ serverAccent: () => "#000" }));

const { applyServerRecovery, sameServerRecovery } = await import("./server-status");

const server = { id: "a", state: "connecting", hostOffline: true, connectionMessage: null } as unknown as MobileServer;

describe("host offline flag", () => {
  it("stays while the phone retries and clears when the host is online", () => {
    const waiting = applyServerRecovery(server, { phase: "waiting", attempt: 1, remainingSeconds: 2 }, null);
    expect(waiting.hostOffline).toBe(true);
    const online = applyServerRecovery(waiting, { phase: "online", attempt: 0, remainingSeconds: 0 }, null);
    expect(online.hostOffline).toBe(false);
    expect(sameServerRecovery(waiting, online)).toBe(false);
  });
});
