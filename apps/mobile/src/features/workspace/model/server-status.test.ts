import type { MobileTranslate } from "@codebot/i18n/mobile";
import { describe, expect, it, vi } from "vitest";
import type { MobileServer } from "./workspace-types";

const translate: MobileTranslate = (key, ..._values) => key;

vi.mock("./server-order", () => ({ serverAccent: () => "#000" }));

const { applyServerRecovery, sameServerRecovery, serverStatusLabel } = await import("./server-status");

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

describe("the label of a server without a connection", () => {
  const label = (reconnecting: boolean, phase: "connecting" | "waiting" | "online") =>
    serverStatusLabel(
      applyServerRecovery(
        { ...server, initialConnectionPending: false },
        { phase, attempt: 1, remainingSeconds: 0 },
        null,
        null,
        false,
        reconnecting,
      ),
      translate,
    );

  it("is Reconnecting first and Offline later", () => {
    expect(label(true, "connecting")).toBe("mobile.workspace.status.reconnecting");
    expect(label(true, "waiting")).toBe("mobile.workspace.status.reconnecting");
    expect(label(false, "connecting")).toBe("mobile.workspace.status.offline");
    expect(label(false, "waiting")).toBe("mobile.workspace.status.offline");
    expect(label(true, "online")).toBe("mobile.workspace.status.online");
  });
});
